import { Server as SocketIOServer, Socket } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import { kafkaService } from './kafkaService';
import { logger } from '../utils/logger';
import jwt from 'jsonwebtoken';

export interface NotificationPayload {
  type: 'email_received' | 'email_sent' | 'email_read' | 'email_starred' | 'email_archived' | 'user_online' | 'user_offline' | 'typing' | 'system_alert';
  userId: string;
  data: any;
  timestamp: string;
  emailId?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
}

export interface UserSocket {
  userId: string;
  socketId: string;
  connectedAt: Date;
  lastActivity: Date;
  deviceInfo?: {
    userAgent: string;
    ip: string;
    platform: string;
  };
}

class NotificationService {
  private io: SocketIOServer | null = null;
  private prisma = new PrismaClient();
  private connectedUsers = new Map<string, UserSocket[]>(); // userId -> array of sockets
  private socketToUser = new Map<string, string>(); // socketId -> userId

  public initialize(io: SocketIOServer) {
    this.io = io;
    this.setupSocketHandlers();
    logger.info('🔌 Notification service initialized with Socket.IO');
    logger.info('🔌 Socket.IO server listening for connections on port 3001');
  }

  private setupSocketHandlers() {
    if (!this.io) return;

    this.io.use(async (socket, next) => {
      try {
        logger.info('🔌 Socket connection attempt from:', socket.handshake.address);
        const token = socket.handshake.auth.token || socket.handshake.query.token;
        if (!token) {
          logger.warn('🔌 Socket connection rejected: No token provided');
          return next(new Error('Authentication token required'));
        }

        logger.info('🔌 Received token (first 20 chars):', token.substring(0, 20) + '...');
        logger.info('🔌 Using JWT_SECRET (first 10 chars):', (process.env.JWT_SECRET || 'your-secret-key').substring(0, 10) + '...');

        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key') as any;
        logger.info('🔌 Token decoded successfully, userId:', decoded.id);
        
        const user = await this.prisma.user.findUnique({
          where: { id: decoded.id },
          select: { id: true, email: true, firstName: true, lastName: true }
        });

        if (!user) {
          logger.warn('🔌 Socket connection rejected: User not found for token');
          return next(new Error('User not found'));
        }

        logger.info('🔌 Socket authenticated for user:', user.email);
        socket.data.user = user;
        next();
      } catch (error) {
        logger.error('🔌 Socket authentication error:', error);
        next(new Error('Invalid authentication token'));
      }
    });

    this.io.on('connection', (socket: Socket) => {
      this.handleConnection(socket);
    });
  }

  private handleConnection(socket: Socket) {
    const user = socket.data.user;
    if (!user) {
      logger.warn('🔌 Connection handler: No user data found');
      return;
    }

    logger.info('🔌 User connected:', user.email, 'Socket ID:', socket.id);

    const userSocket: UserSocket = {
      userId: user.id,
      socketId: socket.id,
      connectedAt: new Date(),
      lastActivity: new Date(),
      deviceInfo: {
        userAgent: socket.handshake.headers['user-agent'] || 'Unknown',
        ip: socket.handshake.address || 'Unknown',
        platform: this.detectPlatform(socket.handshake.headers['user-agent'] || '')
      }
    };

    // Add user to connected users
    if (!this.connectedUsers.has(user.id)) {
      this.connectedUsers.set(user.id, []);
    }
    this.connectedUsers.get(user.id)?.push(userSocket);
    this.socketToUser.set(socket.id, user.id);

    // Join user-specific room
    socket.join(`user:${user.id}`);
    socket.join('authenticated_users');

    logger.info(`User ${user.email} connected via socket ${socket.id}`);

    // Send welcome notification
    socket.emit('notification', {
      type: 'system_alert',
      userId: user.id,
      data: {
        message: 'Connected to SuperSplax Mail Server',
        severity: 'info'
      },
      timestamp: new Date().toISOString(),
      priority: 'normal'
    });

    // Notify other users that this user is online
    this.broadcastUserStatus(user.id, 'online');

    // Send pending notifications
    this.sendPendingNotifications(user.id);

    // Handle socket events
    this.setupSocketEvents(socket);

    socket.on('disconnect', () => {
      this.handleDisconnection(socket);
    });
  }

  private setupSocketEvents(socket: Socket) {
    const user = socket.data.user;

    // Mark email as read in real-time
    socket.on('email:mark_read', async (data: { emailId: string }) => {
      try {
        await this.markEmailAsRead(user.id, data.emailId);
        
        // Broadcast to all user's devices
        socket.to(`user:${user.id}`).emit('notification', {
          type: 'email_read',
          userId: user.id,
          emailId: data.emailId,
          data: { emailId: data.emailId },
          timestamp: new Date().toISOString(),
          priority: 'low'
        });
      } catch (error) {
        logger.error('Error marking email as read:', error);
      }
    });

    // Star/unstar email
    socket.on('email:toggle_star', async (data: { emailId: string, isStarred: boolean }) => {
      try {
        await this.toggleEmailStar(user.id, data.emailId, data.isStarred);
        
        socket.to(`user:${user.id}`).emit('notification', {
          type: 'email_starred',
          userId: user.id,
          emailId: data.emailId,
          data: { emailId: data.emailId, isStarred: data.isStarred },
          timestamp: new Date().toISOString(),
          priority: 'low'
        });
      } catch (error) {
        logger.error('Error toggling email star:', error);
      }
    });

    // Typing indicator for compose
    socket.on('compose:typing', (data: { to: string[] }) => {
      data.to.forEach(recipientEmail => {
        this.notifyUserByEmail(recipientEmail, {
          type: 'typing',
          userId: user.id,
          data: {
            from: user.email,
            message: `${user.firstName} ${user.lastName} is composing an email...`
          },
          timestamp: new Date().toISOString(),
          priority: 'low'
        });
      });
    });

    // Activity tracking
    socket.on('activity', () => {
      const userSockets = this.connectedUsers.get(user.id);
      if (userSockets) {
        const userSocket = userSockets.find(us => us.socketId === socket.id);
        if (userSocket) {
          userSocket.lastActivity = new Date();
        }
      }
    });

    // Request unread count
    socket.on('get_unread_count', async () => {
      try {
        const count = await this.getUnreadEmailCount(user.id);
        socket.emit('unread_count', { count });
      } catch (error) {
        logger.error('Error getting unread count:', error);
      }
    });
  }

  private handleDisconnection(socket: Socket) {
    const userId = this.socketToUser.get(socket.id);
    if (!userId) return;

    // Remove socket from user's connections
    const userSockets = this.connectedUsers.get(userId);
    if (userSockets) {
      const index = userSockets.findIndex(us => us.socketId === socket.id);
      if (index !== -1) {
        userSockets.splice(index, 1);
      }

      // If no more sockets, remove user entirely
      if (userSockets.length === 0) {
        this.connectedUsers.delete(userId);
        this.broadcastUserStatus(userId, 'offline');
      }
    }

    this.socketToUser.delete(socket.id);
    logger.info(`Socket ${socket.id} disconnected`);
  }

  public async processKafkaNotification(notification: any) {
    try {
      switch (notification.type) {
        case 'email_sent':
          await this.handleEmailSent(notification);
          break;
        case 'email_received':
          await this.handleEmailReceived(notification);
          break;
        case 'user_event':
          await this.handleUserEvent(notification);
          break;
        default:
          logger.warn('Unknown notification type:', notification.type);
      }
    } catch (error) {
      logger.error('Error processing Kafka notification:', error);
    }
  }

  private async handleEmailSent(notification: any) {
    const { userId, emailId, metadata } = notification;
    
    // Notify sender
    this.notifyUser(userId, {
      type: 'email_sent',
      userId,
      emailId,
      data: {
        subject: metadata.subject,
        to: metadata.to,
        sentAt: metadata.sentAt
      },
      timestamp: new Date().toISOString(),
      priority: 'normal'
    });

    // Notify recipients
    if (metadata.to) {
      for (const recipientEmail of metadata.to) {
        await this.notifyUserByEmail(recipientEmail, {
          type: 'email_received',
          userId: '', // Will be set by notifyUserByEmail
          emailId,
          data: {
            from: metadata.from,
            subject: metadata.subject,
            receivedAt: metadata.sentAt
          },
          timestamp: new Date().toISOString(),
          priority: 'high'
        });
      }
    }
  }

  private async handleEmailReceived(notification: any) {
    // This is handled in handleEmailSent for internal emails
    // External emails would be processed here
  }

  private async handleUserEvent(notification: any) {
    const { userId, type, metadata } = notification;
    
    this.notifyUser(userId, {
      type: 'system_alert',
      userId,
      data: {
        message: `User event: ${type}`,
        metadata
      },
      timestamp: new Date().toISOString(),
      priority: 'low'
    });
  }

  public notifyUser(userId: string, notification: NotificationPayload) {
    if (!this.io) return;

    const userSockets = this.connectedUsers.get(userId);
    if (userSockets && userSockets.length > 0) {
      // Send to all user's connected devices
      this.io.to(`user:${userId}`).emit('notification', notification);
      logger.info(`Notification sent to user ${userId}:`, notification.type);
    } else {
      // Store notification for later delivery
      this.storeNotificationForLater(userId, notification);
    }
  }

  public async notifyUserByEmail(email: string, notification: Omit<NotificationPayload, 'userId'>) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { email },
        select: { id: true }
      });

      if (user) {
        this.notifyUser(user.id, { ...notification, userId: user.id });
      }
    } catch (error) {
      logger.error('Error notifying user by email:', error);
    }
  }

  public broadcastToAll(notification: Omit<NotificationPayload, 'userId'>) {
    if (!this.io) return;

    this.io.to('authenticated_users').emit('notification', notification);
    logger.info('Broadcast notification sent:', notification.type);
  }

  private broadcastUserStatus(userId: string, status: 'online' | 'offline') {
    if (!this.io) return;

    this.io.to('authenticated_users').emit('user_status', {
      userId,
      status,
      timestamp: new Date().toISOString()
    });
  }

  private async storeNotificationForLater(userId: string, notification: NotificationPayload) {
    try {
      await this.prisma.notification.create({
        data: {
          userId,
          type: notification.type,
          title: this.getNotificationTitle(notification),
          message: this.getNotificationMessage(notification),
          data: JSON.stringify(notification.data),
          priority: notification.priority || 'normal',
          isRead: false,
          emailId: notification.emailId
        }
      });
    } catch (error) {
      logger.error('Error storing notification:', error);
    }
  }

  private async sendPendingNotifications(userId: string) {
    try {
      const notifications = await this.prisma.notification.findMany({
        where: {
          userId,
          isRead: false
        },
        orderBy: {
          createdAt: 'desc'
        },
        take: 10
      });

      for (const notification of notifications) {
        this.notifyUser(userId, {
          type: notification.type as any,
          userId,
          emailId: notification.emailId || undefined,
          data: JSON.parse(notification.data || '{}'),
          timestamp: notification.createdAt.toISOString(),
          priority: notification.priority as any
        });
      }

      // Mark as read
      await this.prisma.notification.updateMany({
        where: {
          userId,
          isRead: false
        },
        data: {
          isRead: true
        }
      });
    } catch (error) {
      logger.error('Error sending pending notifications:', error);
    }
  }

  private async markEmailAsRead(userId: string, emailId: string) {
    await this.prisma.userEmail.updateMany({
      where: {
        userId,
        emailId
      },
      data: {
        isRead: true
      }
    });

    // Publish Kafka event
    await kafkaService.publishEmailEvent({
      type: 'email_read',
      userId,
      emailId,
      timestamp: new Date().toISOString(),
      metadata: { readAt: new Date().toISOString() }
    });
  }

  private async toggleEmailStar(userId: string, emailId: string, isStarred: boolean) {
    await this.prisma.userEmail.updateMany({
      where: {
        userId,
        emailId
      },
      data: {
        isStarred
      }
    });

    // Publish Kafka event
    await kafkaService.publishEmailEvent({
      type: 'email_starred',
      userId,
      emailId,
      timestamp: new Date().toISOString(),
      metadata: { isStarred, starredAt: new Date().toISOString() }
    });
  }

  private async getUnreadEmailCount(userId: string): Promise<number> {
    return await this.prisma.userEmail.count({
      where: {
        userId,
        isRead: false,
        email: {
          deletedAt: null
        }
      }
    });
  }

  private getNotificationTitle(notification: NotificationPayload): string {
    switch (notification.type) {
      case 'email_received':
        return 'New Email';
      case 'email_sent':
        return 'Email Sent';
      case 'email_read':
        return 'Email Read';
      case 'email_starred':
        return 'Email Starred';
      case 'system_alert':
        return 'System Alert';
      default:
        return 'Notification';
    }
  }

  private getNotificationMessage(notification: NotificationPayload): string {
    switch (notification.type) {
      case 'email_received':
        return `From: ${notification.data.from} - Subject: ${notification.data.subject}`;
      case 'email_sent':
        return `Sent to: ${notification.data.to?.join(', ')} - Subject: ${notification.data.subject}`;
      case 'system_alert':
        return notification.data.message;
      default:
        return JSON.stringify(notification.data);
    }
  }

  private detectPlatform(userAgent: string): string {
    if (userAgent.includes('Windows')) return 'Windows';
    if (userAgent.includes('Mac')) return 'macOS';
    if (userAgent.includes('Linux')) return 'Linux';
    if (userAgent.includes('Android')) return 'Android';
    if (userAgent.includes('iPhone') || userAgent.includes('iPad')) return 'iOS';
    return 'Unknown';
  }

  public getConnectedUsers() {
    const users: { [userId: string]: UserSocket[] } = {};
    this.connectedUsers.forEach((sockets, userId) => {
      users[userId] = sockets;
    });
    return users;
  }

  public isUserOnline(userId: string): boolean {
    return this.connectedUsers.has(userId) && this.connectedUsers.get(userId)!.length > 0;
  }

  public getUserConnectionCount(): number {
    return this.connectedUsers.size;
  }

  public getTotalSocketCount(): number {
    let total = 0;
    this.connectedUsers.forEach(sockets => {
      total += sockets.length;
    });
    return total;
  }
}

export const notificationService = new NotificationService();
