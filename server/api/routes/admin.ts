import express from 'express';
import { authenticateToken } from '../../middleware/auth';
import { AuthenticatedRequest } from '../../middleware/auth';
import { PrismaClient } from '@prisma/client';
import { elasticsearchService } from '../../services/elasticsearchService';
import { kafkaService } from '../../services/kafkaService';
import { logger } from '../../utils/logger';

const router = express.Router();
const prisma = new PrismaClient();

// Middleware to check admin permissions
const requireAdmin = async (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { role: true }
    });

    if (!user || user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    next();
  } catch (error) {
    next(error);
  }
};

// Get system overview
router.get('/overview', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const [
      userStats,
      emailStats,
      securityStats,
      elasticsearchStats
    ] = await Promise.all([
      // User statistics
      Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
        prisma.user.count({ where: { lastLoginAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
      ]),
      
      // Email statistics
      Promise.all([
        prisma.email.count(),
        prisma.email.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
        prisma.email.count({ where: { status: 'SENT' } }),
        prisma.email.count({ where: { status: 'DRAFT' } }),
      ]),

      // Security statistics
      Promise.all([
        prisma.securityLog.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
        prisma.securityAlert.count({ where: { isResolved: false } }),
        prisma.blockedIP.count(),
      ]),

      // Elasticsearch statistics
      elasticsearchService.getStats()
    ]);

    const overview = {
      users: {
        total: userStats[0],
        newToday: userStats[1],
        activeToday: userStats[2],
      },
      emails: {
        total: emailStats[0],
        sentToday: emailStats[1],
        totalSent: emailStats[2],
        drafts: emailStats[3],
      },
      security: {
        alertsToday: securityStats[0],
        openAlerts: securityStats[1],
        blockedIPs: securityStats[2],
      },
      elasticsearch: elasticsearchStats,
      system: {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        nodeVersion: process.version,
        environment: process.env.NODE_ENV || 'development',
      }
    };

    res.json(overview);
  } catch (error) {
    next(error);
  }
});

// Get user management data
router.get('/users', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { page = 1, limit = 20, search, role, status } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    let where: any = {};

    if (search) {
      where.OR = [
        { email: { contains: search as string, mode: 'insensitive' } },
        { firstName: { contains: search as string, mode: 'insensitive' } },
        { lastName: { contains: search as string, mode: 'insensitive' } },
      ];
    }

    if (role) {
      where.role = role;
    }

    if (status === 'active') {
      where.isActive = true;
    } else if (status === 'inactive') {
      where.isActive = false;
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true,
          createdAt: true,
          lastLoginAt: true,
          _count: {
            select: {
              sentEmails: true,
              userEmails: true,
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: Number(limit),
      }),
      prisma.user.count({ where })
    ]);

    res.json({
      users,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / Number(limit)),
      }
    });
  } catch (error) {
    next(error);
  }
});

// Get email analytics
router.get('/analytics/emails', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { timeRange = '24h' } = req.query;
    
    const [
      databaseStats,
      elasticsearchAnalytics
    ] = await Promise.all([
      // Database analytics
      Promise.all([
        prisma.email.groupBy({
          by: ['status'],
          _count: { status: true },
        }),
        prisma.email.findMany({
          where: {
            createdAt: {
              gte: new Date(Date.now() - 24 * 60 * 60 * 1000)
            }
          },
          select: {
            createdAt: true,
            status: true,
          },
          orderBy: { createdAt: 'asc' }
        })
      ]),
      
      // Elasticsearch analytics
      elasticsearchService.getEmailAnalytics(undefined, timeRange as string)
    ]);

    const analytics = {
      statusDistribution: databaseStats[0],
      timelineData: databaseStats[1],
      elasticsearchData: elasticsearchAnalytics,
    };

    res.json(analytics);
  } catch (error) {
    next(error);
  }
});

// Get user analytics
router.get('/analytics/users', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { timeRange = '24h' } = req.query;
    
    const [
      databaseStats,
      elasticsearchAnalytics
    ] = await Promise.all([
      // Database analytics
      Promise.all([
        prisma.user.groupBy({
          by: ['role'],
          _count: { role: true },
        }),
        prisma.user.findMany({
          where: {
            createdAt: {
              gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // Last 7 days
            }
          },
          select: {
            createdAt: true,
            role: true,
          },
          orderBy: { createdAt: 'asc' }
        })
      ]),
      
      // Elasticsearch analytics
      elasticsearchService.getUserAnalytics(timeRange as string)
    ]);

    const analytics = {
      roleDistribution: databaseStats[0],
      registrationTrend: databaseStats[1],
      elasticsearchData: elasticsearchAnalytics,
    };

    res.json(analytics);
  } catch (error) {
    next(error);
  }
});

// Get security dashboard
router.get('/security', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { timeRange = '24h' } = req.query;
    
    const [
      securityLogs,
      securityAlerts,
      blockedIPs,
      elasticsearchAlerts
    ] = await Promise.all([
      prisma.securityLog.findMany({
        where: {
          createdAt: {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000)
          }
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          user: {
            select: {
              email: true,
              firstName: true,
              lastName: true,
            }
          }
        }
      }),
      
      prisma.securityAlert.findMany({
        where: { isResolved: false },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: {
          user: {
            select: {
              email: true,
              firstName: true,
              lastName: true,
            }
          }
        }
      }),
      
      prisma.blockedIP.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),

      elasticsearchService.getSecurityAlerts(timeRange as string)
    ]);

    const security = {
      logs: securityLogs,
      alerts: securityAlerts,
      blockedIPs,
      elasticsearchAlerts,
    };

    res.json(security);
  } catch (error) {
    next(error);
  }
});

// Get system health
router.get('/health', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const health = {
      timestamp: new Date().toISOString(),
      services: {
        database: { status: 'healthy' },
        kafka: { status: kafkaService.isConnected ? 'healthy' : 'unhealthy' },
        elasticsearch: await elasticsearchService.getStats(),
        redis: { status: 'unknown' }, // Add Redis health check if needed
      },
      system: {
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        cpu: process.cpuUsage(),
        version: process.version,
        platform: process.platform,
      }
    };

    res.json(health);
  } catch (error) {
    next(error);
  }
});

// Update user (admin action)
router.put('/users/:id', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { id } = req.params;
    const { role, isActive } = req.body;

    const user = await prisma.user.update({
      where: { id },
      data: {
        ...(role && { role }),
        ...(isActive !== undefined && { isActive }),
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isActive: true,
      }
    });

    // Log admin action
    await prisma.securityLog.create({
      data: {
        userId: req.user!.id,
        action: 'USER_UPDATED',
        details: `Updated user ${user.email}`,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent') || '',
        metadata: { targetUserId: id, changes: { role, isActive } },
      }
    });

    res.json({ message: 'User updated successfully', user });
  } catch (error) {
    next(error);
  }
});

// Delete user (admin action)
router.delete('/users/:id', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { id } = req.params;
    
    // Soft delete user
    const user = await prisma.user.update({
      where: { id },
      data: { isActive: false },
      select: { email: true }
    });

    // Log admin action
    await prisma.securityLog.create({
      data: {
        userId: req.user!.id,
        action: 'USER_DELETED',
        details: `Deleted user ${user.email}`,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent') || '',
        metadata: { targetUserId: id },
      }
    });

    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    next(error);
  }
});

// Resolve security alert
router.put('/security/alerts/:id/resolve', authenticateToken, requireAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { id } = req.params;
    const { resolution } = req.body;

    const alert = await prisma.securityAlert.update({
      where: { id },
      data: {
        isResolved: true,
        resolvedAt: new Date(),
        resolvedBy: req.user!.id,
        resolution,
      }
    });

    res.json({ message: 'Security alert resolved', alert });
  } catch (error) {
    next(error);
  }
});

export default router;
