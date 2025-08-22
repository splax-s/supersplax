import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { kafkaService } from './kafkaService';

interface SecurityEvent {
  type: 'failed_login' | 'rate_limit_exceeded' | 'suspicious_activity' | 'malware_detected' | 'unauthorized_access' | 'account_locked' | 'password_reset' | 'admin_action';
  userId?: string;
  ipAddress: string;
  userAgent?: string;
  resource?: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  metadata?: Record<string, any>;
  timestamp: Date;
}

interface ThreatAnalysis {
  threatLevel: 'low' | 'medium' | 'high' | 'critical';
  indicators: string[];
  recommendations: string[];
  shouldBlock: boolean;
  shouldAlert: boolean;
}

export class SecurityMonitoringService {
  private prisma: PrismaClient;
  private readonly alertThresholds = {
    failedLogins: parseInt(process.env.ALERT_THRESHOLD_FAILED_LOGINS || '10'),
    rateLimitHits: parseInt(process.env.ALERT_THRESHOLD_RATE_LIMIT_HITS || '50'),
    suspiciousActivity: 5
  };

  constructor() {
    this.prisma = new PrismaClient();
  }

  /**
   * Log a security event and perform threat analysis
   */
  async logSecurityEvent(event: SecurityEvent): Promise<void> {
    try {
      // Store security event in database
      const securityLog = await this.prisma.securityLog.create({
        data: {
          type: event.type,
          userId: event.userId,
          ipAddress: event.ipAddress,
          userAgent: event.userAgent,
          resource: event.resource,
          severity: event.severity,
          metadata: event.metadata as any,
          timestamp: event.timestamp
        }
      });

      // Perform threat analysis
      const analysis = await this.analyzeThreat(event);

      // Log to application logger
      logger.warn('Security Event', {
        eventId: securityLog.id,
        type: event.type,
        severity: event.severity,
        threatLevel: analysis.threatLevel,
        userId: event.userId,
        ipAddress: event.ipAddress
      });

      // Publish to Kafka for real-time monitoring
      await kafkaService.publishSecurityEvent({
        eventId: securityLog.id,
        ...event,
        analysis
      });

      // Check if alerts should be sent
      if (analysis.shouldAlert) {
        await this.sendSecurityAlert(event, analysis);
      }

      // Take automated actions if necessary
      if (analysis.shouldBlock) {
        await this.takeSecurityAction(event, analysis);
      }

    } catch (error) {
      logger.error('Failed to log security event:', error);
    }
  }

  /**
   * Analyze threat level based on event patterns and history
   */
  private async analyzeThreat(event: SecurityEvent): Promise<ThreatAnalysis> {
    const indicators: string[] = [];
    const recommendations: string[] = [];
    let threatLevel: ThreatAnalysis['threatLevel'] = 'low';
    let shouldBlock = false;
    let shouldAlert = false;

    // Analyze failed login patterns
    if (event.type === 'failed_login' && event.userId) {
      const recentFailedLogins = await this.prisma.securityLog.count({
        where: {
          type: 'failed_login',
          userId: event.userId,
          timestamp: {
            gte: new Date(Date.now() - 15 * 60 * 1000) // Last 15 minutes
          }
        }
      });

      if (recentFailedLogins >= 5) {
        indicators.push('Multiple failed login attempts');
        threatLevel = 'high';
        shouldBlock = true;
        recommendations.push('Lock user account temporarily');
      }
    }

    // Analyze IP-based threats
    if (event.ipAddress) {
      const recentEventsFromIP = await this.prisma.securityLog.count({
        where: {
          ipAddress: event.ipAddress,
          timestamp: {
            gte: new Date(Date.now() - 60 * 60 * 1000) // Last hour
          }
        }
      });

      if (recentEventsFromIP >= 20) {
        indicators.push('High activity from single IP');
        threatLevel = 'medium';
        recommendations.push('Monitor IP address closely');
      }

      // Check for distributed attacks
      const uniqueUsersFromIP = await this.prisma.securityLog.groupBy({
        by: ['userId'],
        where: {
          ipAddress: event.ipAddress,
          timestamp: {
            gte: new Date(Date.now() - 60 * 60 * 1000)
          }
        }
      });

      if (uniqueUsersFromIP.length >= 10) {
        indicators.push('Multiple user accounts targeted from single IP');
        threatLevel = 'high';
        shouldAlert = true;
        recommendations.push('Investigate potential distributed attack');
      }
    }

    // Analyze rate limiting patterns
    if (event.type === 'rate_limit_exceeded') {
      const rateLimitEvents = await this.prisma.securityLog.count({
        where: {
          type: 'rate_limit_exceeded',
          ipAddress: event.ipAddress,
          timestamp: {
            gte: new Date(Date.now() - 30 * 60 * 1000) // Last 30 minutes
          }
        }
      });

      if (rateLimitEvents >= this.alertThresholds.rateLimitHits) {
        indicators.push('Persistent rate limit violations');
        threatLevel = 'medium';
        shouldAlert = true;
        recommendations.push('Consider IP blocking');
      }
    }

    // Analyze suspicious user agent patterns
    if (event.userAgent) {
      const suspiciousPatterns = [
        /bot/i,
        /crawler/i,
        /scanner/i,
        /wget/i,
        /curl/i,
        /python/i,
        /perl/i,
        /automated/i
      ];

      const isSuspiciousAgent = suspiciousPatterns.some(pattern => 
        pattern.test(event.userAgent!)
      );

      if (isSuspiciousAgent) {
        indicators.push('Suspicious user agent detected');
        threatLevel = threatLevel === 'low' ? 'medium' : threatLevel;
        recommendations.push('Verify if request is from legitimate client');
      }
    }

    // Analyze time-based patterns
    const hour = event.timestamp.getHours();
    if (hour >= 2 && hour <= 5) { // Late night activity
      const nightEvents = await this.prisma.securityLog.count({
        where: {
          userId: event.userId,
          timestamp: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // Last week
          }
        }
      });

      const totalEvents = await this.prisma.securityLog.count({
        where: {
          userId: event.userId,
          timestamp: {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
          }
        }
      });

      if (nightEvents / totalEvents > 0.5) {
        indicators.push('Unusual activity hours detected');
        recommendations.push('Verify user timezone and activity patterns');
      }
    }

    // Set alert flag based on severity and patterns
    if (event.severity === 'critical' || threatLevel === 'critical') {
      shouldAlert = true;
    }

    if (event.severity === 'high' || threatLevel === 'high') {
      shouldAlert = true;
    }

    return {
      threatLevel,
      indicators,
      recommendations,
      shouldBlock,
      shouldAlert
    };
  }

  /**
   * Send security alert to administrators
   */
  private async sendSecurityAlert(event: SecurityEvent, analysis: ThreatAnalysis): Promise<void> {
    try {
      const alertMessage = {
        title: `Security Alert: ${event.type}`,
        severity: analysis.threatLevel,
        timestamp: event.timestamp.toISOString(),
        details: {
          eventType: event.type,
          userId: event.userId,
          ipAddress: event.ipAddress,
          resource: event.resource,
          threatLevel: analysis.threatLevel,
          indicators: analysis.indicators,
          recommendations: analysis.recommendations
        }
      };

      // Log alert
      logger.error('Security Alert Generated', alertMessage);

      // Publish alert to Kafka
      await kafkaService.publishSecurityAlert(alertMessage);

      // Create alert record in database
      await this.prisma.securityAlert.create({
        data: {
          type: event.type,
          severity: analysis.threatLevel,
          title: alertMessage.title,
          message: JSON.stringify(alertMessage.details),
          resolved: false,
          createdAt: new Date()
        }
      });

      // Send webhook notification if configured
      if (process.env.SECURITY_ALERT_WEBHOOK) {
        await this.sendWebhookAlert(alertMessage);
      }

    } catch (error) {
      logger.error('Failed to send security alert:', error);
    }
  }

  /**
   * Take automated security actions
   */
  private async takeSecurityAction(event: SecurityEvent, analysis: ThreatAnalysis): Promise<void> {
    try {
      // Lock user account if multiple failed logins
      if (event.type === 'failed_login' && event.userId && analysis.shouldBlock) {
        await this.prisma.user.update({
          where: { id: event.userId },
          data: {
            isLocked: true,
            lockedAt: new Date(),
            failedLoginAttempts: {
              increment: 1
            }
          }
        });

        logger.warn('User account locked due to security event', {
          userId: event.userId,
          reason: 'Multiple failed login attempts'
        });
      }

      // Add IP to temporary blocklist
      if (analysis.threatLevel === 'high' || analysis.threatLevel === 'critical') {
        await this.prisma.blockedIP.upsert({
          where: { ipAddress: event.ipAddress },
          update: {
            reason: `Security threat detected: ${analysis.indicators.join(', ')}`,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
            updatedAt: new Date()
          },
          create: {
            ipAddress: event.ipAddress,
            reason: `Security threat detected: ${analysis.indicators.join(', ')}`,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            createdAt: new Date()
          }
        });

        logger.warn('IP address temporarily blocked', {
          ipAddress: event.ipAddress,
          reason: analysis.indicators.join(', ')
        });
      }

    } catch (error) {
      logger.error('Failed to take security action:', error);
    }
  }

  /**
   * Send webhook alert to external monitoring system
   */
  private async sendWebhookAlert(alert: any): Promise<void> {
    try {
      const webhookUrl = process.env.SECURITY_ALERT_WEBHOOK;
      if (!webhookUrl) return;

      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'SuperSplax-Mail-Security'
        },
        body: JSON.stringify(alert)
      });

      if (!response.ok) {
        throw new Error(`Webhook alert failed: ${response.status}`);
      }

      logger.info('Security alert webhook sent successfully');

    } catch (error) {
      logger.error('Failed to send webhook alert:', error);
    }
  }

  /**
   * Get security statistics and metrics
   */
  async getSecurityMetrics(timeRange: 'hour' | 'day' | 'week' | 'month' = 'day'): Promise<any> {
    const timeRangeMs = {
      hour: 60 * 60 * 1000,
      day: 24 * 60 * 60 * 1000,
      week: 7 * 24 * 60 * 60 * 1000,
      month: 30 * 24 * 60 * 60 * 1000
    };

    const since = new Date(Date.now() - timeRangeMs[timeRange]);

    const [
      totalEvents,
      eventsByType,
      eventsBySeverity,
      topIPs,
      lockedAccounts,
      activeAlerts
    ] = await Promise.all([
      this.prisma.securityLog.count({
        where: { timestamp: { gte: since } }
      }),
      this.prisma.securityLog.groupBy({
        by: ['type'],
        _count: { type: true },
        where: { timestamp: { gte: since } }
      }),
      this.prisma.securityLog.groupBy({
        by: ['severity'],
        _count: { severity: true },
        where: { timestamp: { gte: since } }
      }),
      this.prisma.securityLog.groupBy({
        by: ['ipAddress'],
        _count: { ipAddress: true },
        where: { timestamp: { gte: since } },
        orderBy: { _count: { ipAddress: 'desc' } },
        take: 10
      }),
      this.prisma.user.count({
        where: { isLocked: true }
      }),
      this.prisma.securityAlert.count({
        where: { resolved: false }
      })
    ]);

    return {
      timeRange,
      period: since.toISOString(),
      summary: {
        totalEvents,
        lockedAccounts,
        activeAlerts
      },
      breakdown: {
        byType: eventsByType,
        bySeverity: eventsBySeverity,
        topIPs: topIPs.map(ip => ({
          address: ip.ipAddress,
          events: ip._count.ipAddress
        }))
      }
    };
  }

  /**
   * Clean up old security logs and expired blocks
   */
  async cleanupSecurityData(): Promise<void> {
    try {
      const retentionDays = parseInt(process.env.AUDIT_RETENTION_DAYS || '90');
      const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

      // Delete old security logs
      const deletedLogs = await this.prisma.securityLog.deleteMany({
        where: {
          timestamp: { lt: cutoffDate }
        }
      });

      // Delete expired IP blocks
      const deletedBlocks = await this.prisma.blockedIP.deleteMany({
        where: {
          expiresAt: { lt: new Date() }
        }
      });

      logger.info('Security data cleanup completed', {
        deletedLogs: deletedLogs.count,
        deletedBlocks: deletedBlocks.count,
        retentionDays
      });

    } catch (error) {
      logger.error('Failed to cleanup security data:', error);
    }
  }
}

export const securityMonitoringService = new SecurityMonitoringService();
