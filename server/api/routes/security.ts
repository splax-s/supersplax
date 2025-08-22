import express from 'express';
import { PrismaClient } from '@prisma/client';
import { authenticateToken, requireRole } from '../../middleware/security';
import { securityMonitoringService } from '../../services/securityMonitoringService';
import { logger } from '../../utils/logger';

const router = express.Router();
const prisma = new PrismaClient();

// Apply authentication to all security dashboard routes
router.use(authenticateToken);

// Security dashboard overview
router.get('/dashboard', async (req, res) => {
  try {
    const user = (req as any).user;
    const { timeRange = 'day' } = req.query;

    // Get security metrics
    const metrics = await securityMonitoringService.getSecurityMetrics(timeRange as any);

    // Get recent security events
    const recentEvents = await prisma.securityLog.findMany({
      take: 20,
      orderBy: { timestamp: 'desc' },
      select: {
        id: true,
        type: true,
        severity: true,
        ipAddress: true,
        timestamp: true,
        metadata: true
      }
    });

    // Get active security alerts
    const activeAlerts = await prisma.securityAlert.findMany({
      where: { resolved: false },
      orderBy: { createdAt: 'desc' },
      take: 10
    });

    // Get blocked IPs
    const blockedIPs = await prisma.blockedIP.findMany({
      where: {
        expiresAt: { gt: new Date() }
      },
      orderBy: { createdAt: 'desc' },
      take: 20
    });

    // Get locked accounts
    const lockedAccounts = await prisma.user.findMany({
      where: {
        OR: [
          { isLocked: true },
          { lockedUntil: { gt: new Date() } }
        ]
      },
      select: {
        id: true,
        email: true,
        username: true,
        isLocked: true,
        lockedUntil: true,
        failedLoginAttempts: true
      },
      take: 10
    });

    res.json({
      metrics,
      recentEvents,
      activeAlerts,
      blockedIPs,
      lockedAccounts,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error('Security dashboard error:', error);
    res.status(500).json({
      error: 'Failed to load security dashboard',
      code: 'DASHBOARD_ERROR'
    });
  }
});

// Get detailed security event logs
router.get('/events', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 50,
      type,
      severity,
      ipAddress,
      userId,
      fromDate,
      toDate
    } = req.query;

    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string) || 50));
    const skip = (pageNum - 1) * limitNum;

    // Build filter conditions
    const where: any = {};

    if (type) where.type = type;
    if (severity) where.severity = severity;
    if (ipAddress) where.ipAddress = ipAddress;
    if (userId) where.userId = userId;

    if (fromDate || toDate) {
      where.timestamp = {};
      if (fromDate) where.timestamp.gte = new Date(fromDate as string);
      if (toDate) where.timestamp.lte = new Date(toDate as string);
    }

    const [events, total] = await Promise.all([
      prisma.securityLog.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              username: true
            }
          }
        },
        orderBy: { timestamp: 'desc' },
        skip,
        take: limitNum
      }),
      prisma.securityLog.count({ where })
    ]);

    res.json({
      events,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        hasMore: total > pageNum * limitNum,
        totalPages: Math.ceil(total / limitNum)
      }
    });

  } catch (error) {
    logger.error('Security events error:', error);
    res.status(500).json({
      error: 'Failed to retrieve security events',
      code: 'EVENTS_ERROR'
    });
  }
});

// Get security alerts
router.get('/alerts', async (req, res) => {
  try {
    const { resolved = 'false' } = req.query;

    const alerts = await prisma.securityAlert.findMany({
      where: {
        resolved: resolved === 'true'
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });

    res.json({ alerts });

  } catch (error) {
    logger.error('Security alerts error:', error);
    res.status(500).json({
      error: 'Failed to retrieve security alerts',
      code: 'ALERTS_ERROR'
    });
  }
});

// Resolve security alert
router.patch('/alerts/:alertId/resolve', async (req, res) => {
  try {
    const user = (req as any).user;
    const { alertId } = req.params;
    const { resolution } = req.body;

    const alert = await prisma.securityAlert.update({
      where: { id: alertId },
      data: {
        resolved: true,
        resolvedAt: new Date(),
        resolvedBy: user.id,
        resolution: resolution || 'Resolved by administrator'
      }
    });

    // Log admin action
    await securityMonitoringService.logSecurityEvent({
      type: 'admin_action',
      userId: user.id,
      ipAddress: req.ip || 'unknown',
      userAgent: req.headers['user-agent'],
      resource: alertId,
      severity: 'low',
      timestamp: new Date(),
      metadata: {
        action: 'resolve_alert',
        alertType: alert.type,
        resolution
      }
    });

    res.json({ message: 'Alert resolved successfully', alert });

  } catch (error) {
    logger.error('Resolve alert error:', error);
    res.status(500).json({
      error: 'Failed to resolve alert',
      code: 'RESOLVE_ALERT_ERROR'
    });
  }
});

// Get blocked IPs
router.get('/blocked-ips', async (req, res) => {
  try {
    const { active = 'true' } = req.query;

    const where: any = {};
    if (active === 'true') {
      where.expiresAt = { gt: new Date() };
    }

    const blockedIPs = await prisma.blockedIP.findMany({
      where,
      orderBy: { createdAt: 'desc' }
    });

    res.json({ blockedIPs });

  } catch (error) {
    logger.error('Blocked IPs error:', error);
    res.status(500).json({
      error: 'Failed to retrieve blocked IPs',
      code: 'BLOCKED_IPS_ERROR'
    });
  }
});

// Block IP address
router.post('/block-ip', async (req, res) => {
  try {
    const user = (req as any).user;
    const { ipAddress, reason, duration = 24 } = req.body;

    if (!ipAddress) {
      return res.status(400).json({
        error: 'IP address is required',
        code: 'MISSING_IP_ADDRESS'
      });
    }

    // Validate IP address format
    const ipRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
    if (!ipRegex.test(ipAddress)) {
      return res.status(400).json({
        error: 'Invalid IP address format',
        code: 'INVALID_IP_FORMAT'
      });
    }

    const expiresAt = new Date(Date.now() + duration * 60 * 60 * 1000); // hours to milliseconds

    const blockedIP = await prisma.blockedIP.upsert({
      where: { ipAddress },
      update: {
        reason: reason || 'Manually blocked by administrator',
        expiresAt,
        updatedAt: new Date()
      },
      create: {
        ipAddress,
        reason: reason || 'Manually blocked by administrator',
        expiresAt,
        createdAt: new Date()
      }
    });

    // Log admin action
    await securityMonitoringService.logSecurityEvent({
      type: 'admin_action',
      userId: user.id,
      ipAddress: req.ip || 'unknown',
      userAgent: req.headers['user-agent'],
      resource: ipAddress,
      severity: 'medium',
      timestamp: new Date(),
      metadata: {
        action: 'block_ip',
        blockedIP: ipAddress,
        reason,
        duration
      }
    });

    res.status(201).json({
      message: 'IP address blocked successfully',
      blockedIP
    });

  } catch (error) {
    logger.error('Block IP error:', error);
    res.status(500).json({
      error: 'Failed to block IP address',
      code: 'BLOCK_IP_ERROR'
    });
  }
});

// Unblock IP address
router.delete('/blocked-ips/:ipId', async (req, res) => {
  try {
    const user = (req as any).user;
    const { ipId } = req.params;

    const blockedIP = await prisma.blockedIP.findUnique({
      where: { id: ipId }
    });

    if (!blockedIP) {
      return res.status(404).json({
        error: 'Blocked IP not found',
        code: 'BLOCKED_IP_NOT_FOUND'
      });
    }

    await prisma.blockedIP.delete({
      where: { id: ipId }
    });

    // Log admin action
    await securityMonitoringService.logSecurityEvent({
      type: 'admin_action',
      userId: user.id,
      ipAddress: req.ip || 'unknown',
      userAgent: req.headers['user-agent'],
      resource: blockedIP.ipAddress,
      severity: 'low',
      timestamp: new Date(),
      metadata: {
        action: 'unblock_ip',
        unblockedIP: blockedIP.ipAddress
      }
    });

    res.json({ message: 'IP address unblocked successfully' });

  } catch (error) {
    logger.error('Unblock IP error:', error);
    res.status(500).json({
      error: 'Failed to unblock IP address',
      code: 'UNBLOCK_IP_ERROR'
    });
  }
});

// Unlock user account
router.post('/unlock-account', async (req, res) => {
  try {
    const adminUser = (req as any).user;
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({
        error: 'User ID is required',
        code: 'MISSING_USER_ID'
      });
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        isLocked: false,
        lockedUntil: null,
        failedLoginAttempts: 0
      },
      select: {
        id: true,
        email: true,
        username: true
      }
    });

    // Log admin action
    await securityMonitoringService.logSecurityEvent({
      type: 'admin_action',
      userId: adminUser.id,
      ipAddress: req.ip || 'unknown',
      userAgent: req.headers['user-agent'],
      resource: userId,
      severity: 'medium',
      timestamp: new Date(),
      metadata: {
        action: 'unlock_account',
        unlockedUser: user.email
      }
    });

    res.json({
      message: 'User account unlocked successfully',
      user
    });

  } catch (error) {
    logger.error('Unlock account error:', error);
    res.status(500).json({
      error: 'Failed to unlock user account',
      code: 'UNLOCK_ACCOUNT_ERROR'
    });
  }
});

// Security audit report
router.get('/audit-report', async (req, res) => {
  try {
    const { fromDate, toDate, format = 'json' } = req.query;

    const dateFilter: any = {};
    if (fromDate) dateFilter.gte = new Date(fromDate as string);
    if (toDate) dateFilter.lte = new Date(toDate as string);

    // Get comprehensive audit data
    const [
      securityEvents,
      auditLogs,
      sessionData,
      emailActivities
    ] = await Promise.all([
      prisma.securityLog.findMany({
        where: dateFilter.gte || dateFilter.lte ? { timestamp: dateFilter } : {},
        include: {
          user: {
            select: { email: true, username: true }
          }
        }
      }),
      prisma.auditLog.findMany({
        where: dateFilter.gte || dateFilter.lte ? { timestamp: dateFilter } : {},
        include: {
          user: {
            select: { email: true, username: true }
          }
        }
      }),
      prisma.session.findMany({
        where: dateFilter.gte || dateFilter.lte ? { createdAt: dateFilter } : {},
        include: {
          user: {
            select: { email: true, username: true }
          }
        }
      }),
      prisma.email.findMany({
        where: dateFilter.gte || dateFilter.lte ? { createdAt: dateFilter } : {},
        select: {
          id: true,
          subject: true,
          createdAt: true,
          sender: {
            select: { email: true }
          }
        }
      })
    ]);

    const auditReport = {
      reportGenerated: new Date().toISOString(),
      period: {
        from: fromDate || 'all time',
        to: toDate || 'now'
      },
      summary: {
        securityEvents: securityEvents.length,
        auditLogs: auditLogs.length,
        sessions: sessionData.length,
        emails: emailActivities.length
      },
      securityEvents,
      auditLogs,
      sessionData,
      emailActivities
    };

    if (format === 'csv') {
      // Convert to CSV format
      const csvData = this.convertToCSV(auditReport);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="security-audit-report.csv"');
      res.send(csvData);
    } else {
      res.json(auditReport);
    }

  } catch (error) {
    logger.error('Audit report error:', error);
    res.status(500).json({
      error: 'Failed to generate audit report',
      code: 'AUDIT_REPORT_ERROR'
    });
  }
});

export default router;
