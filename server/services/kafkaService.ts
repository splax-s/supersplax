import { Kafka, Producer, Consumer } from 'kafkajs';
import { logger } from '../utils/logger';

class KafkaService {
  private kafka: Kafka;
  private producer: Producer | null = null;
  private consumer: Consumer | null = null;
  private isConnected = false;
  private notificationService: any = null;

  constructor() {
    this.kafka = new Kafka({
      clientId: 'supersplax-mail-server',
      brokers: [process.env.KAFKA_BROKERS || 'localhost:9092'],
      retry: {
        initialRetryTime: 1000,
        retries: 5,
      },
    });
  }

  setNotificationService(notificationService: any) {
    this.notificationService = notificationService;
  }

  async connect(): Promise<void> {
    try {
      // Wait for Kafka to be ready (the lensesio/fast-data-dev takes some time to start)
      await new Promise(resolve => setTimeout(resolve, 10000));
      
      this.producer = this.kafka.producer({
        maxInFlightRequests: 1,
        idempotent: false, // Simplified for development
      });

      this.consumer = this.kafka.consumer({
        groupId: 'supersplax-mail-group',
        sessionTimeout: 30000,
        heartbeatInterval: 3000,
      });

      await this.producer.connect();
      await this.consumer.connect();

      this.isConnected = true;
      logger.info('Kafka service connected successfully to lensesio/fast-data-dev');

      // Subscribe to topics
      await this.consumer.subscribe({
        topics: ['email-events', 'user-events', 'notification-events'],
        fromBeginning: false,
      });

      // Start consuming messages
      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          await this.handleMessage(topic, partition, message);
        },
      });

    } catch (error) {
      logger.error('Failed to connect to Kafka:', error);
      this.isConnected = false;
      
      // Retry connection after 60 seconds for the new setup
      setTimeout(() => {
        logger.info('Retrying Kafka connection...');
        this.connect();
      }, 60000);
    }
  }

  async disconnect(): Promise<void> {
    try {
      if (this.producer) {
        await this.producer.disconnect();
        this.producer = null;
      }
      if (this.consumer) {
        await this.consumer.disconnect();
        this.consumer = null;
      }
      this.isConnected = false;
      logger.info('Kafka service disconnected');
    } catch (error) {
      logger.error('Error disconnecting from Kafka:', error);
    }
  }

  async publishEmailEvent(event: EmailEvent): Promise<void> {
    if (!this.isConnected || !this.producer) {
      logger.debug('📧 Kafka not connected, skipping email event publication');
      return;
    }

    try {
      await this.producer.send({
        topic: 'email-events',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify(event),
            timestamp: Date.now().toString(),
          },
        ],
      });
      logger.info(`📧 Published email event: ${event.type} for user ${event.userId}`);
    } catch (error) {
      logger.error('❌ Failed to publish email event:', error);
    }
  }

  async publishUserEvent(event: UserEvent): Promise<void> {
    if (!this.isConnected || !this.producer) {
      logger.debug('👤 Kafka not connected, skipping user event publication');
      return;
    }

    try {
      await this.producer.send({
        topic: 'user-events',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify(event),
            timestamp: Date.now().toString(),
          },
        ],
      });
      logger.info(`👤 Published user event: ${event.type} for user ${event.userId}`);
    } catch (error) {
      logger.error('❌ Failed to publish user event:', error);
    }
  }

  async publishNotificationEvent(event: NotificationEvent): Promise<void> {
    if (!this.isConnected || !this.producer) {
      logger.warn('Kafka not connected, skipping notification event');
      return;
    }

    try {
      await this.producer.send({
        topic: 'notification-events',
        messages: [
          {
            key: event.userId,
            value: JSON.stringify(event),
            timestamp: Date.now().toString(),
          },
        ],
      });
      logger.info(`Published notification event: ${event.type} for user ${event.userId}`);
    } catch (error) {
      logger.error('Failed to publish notification event:', error);
    }
  }

  private async handleMessage(topic: string, partition: number, message: any): Promise<void> {
    try {
      const data = JSON.parse(message.value?.toString() || '{}');
      logger.info(`Received message from topic ${topic}:`, {
        partition,
        offset: message.offset,
        data,
      });

      switch (topic) {
        case 'email-events':
          await this.handleEmailEvent(data);
          break;
        case 'user-events':
          await this.handleUserEvent(data);
          break;
        case 'notification-events':
          await this.handleNotificationEvent(data);
          break;
        default:
          logger.warn(`Unknown topic: ${topic}`);
      }
    } catch (error) {
      logger.error(`Error handling message from topic ${topic}:`, error);
    }
  }

  private async handleEmailEvent(event: EmailEvent): Promise<void> {
    logger.info('Processing email event:', event);
    
    // Handle different email events
    switch (event.type) {
      case 'email_sent':
        // Update analytics, send confirmations, trigger notifications
        logger.info(`📧 Email sent by user ${event.userId}: ${event.metadata?.subject}`);
        break;
      case 'email_received':
        // Trigger notifications, update counters, etc.
        logger.info(`📧 Email received by user ${event.userId}: ${event.metadata?.subject}`);
        break;
      case 'email_read':
        // Update read status, analytics, etc.
        logger.info(`📖 Email read by user ${event.userId}: ${event.metadata?.action || 'read'}`);
        break;
      case 'email_deleted':
        // Clean up resources, update analytics, etc.
        logger.info(`🗑️ Email deleted by user ${event.userId}: moved to trash`);
        break;
      case 'email_starred':
        // Update analytics, trigger UI updates
        logger.info(`⭐ Email ${event.metadata?.action} by user ${event.userId}`);
        break;
      case 'email_archived':
        // Handle archive events
        logger.info(`📦 Email archived by user ${event.userId}`);
        break;
      case 'email_restored':
        // Handle restore from archive events
        logger.info(`📥 Email restored from archive by user ${event.userId}`);
        break;
      case 'email_undeleted':
        // Handle restore from trash events
        logger.info(`♻️ Email restored from trash by user ${event.userId}`);
        break;
      case 'email_permanently_deleted':
        // Handle permanent deletion events
        logger.info(`💀 Email permanently deleted by user ${event.userId}`);
        break;
      default:
        logger.warn(`Unknown email event type: ${event.type}`);
    }
  }

  private async handleUserEvent(event: UserEvent): Promise<void> {
    logger.info('Processing user event:', event);
    
    switch (event.type) {
      case 'user_registered':
        // Send welcome email, setup default folders, etc.
        logger.info(`👤 User registered: ${event.metadata?.email}`);
        break;
      case 'user_login':
        // Update last login, security checks, etc.
        logger.info(`🔐 User login: ${event.metadata?.email} at ${event.metadata?.loginTime}`);
        break;
      case 'user_logout':
        // Clean up sessions, etc.
        logger.info(`🚪 User logout: ${event.userId}`);
        break;
      case 'user_settings_updated':
        // Handle settings changes
        logger.info(`⚙️ User settings updated: ${event.userId}`);
        break;
      default:
        logger.warn(`Unknown user event type: ${event.type}`);
    }
  }

  private async handleNotificationEvent(event: NotificationEvent): Promise<void> {
    logger.info('Processing notification event:', event);
    
    // Forward to notification service if available
    if (this.notificationService && this.notificationService.processKafkaNotification) {
      await this.notificationService.processKafkaNotification(event);
    }
    
    switch (event.type) {
      case 'push_notification':
        // Send push notification
        break;
      case 'email_notification':
        // Send email notification
        break;
      case 'sms_notification':
        // Send SMS notification
        break;
      default:
        logger.warn(`Unknown notification event type: ${event.type}`);
    }
  }

  get connected(): boolean {
    return this.isConnected;
  }
}

// Event type definitions
export interface EmailEvent {
  type: 'email_sent' | 'email_received' | 'email_read' | 'email_deleted' | 'email_starred' | 
        'email_archived' | 'email_restored' | 'email_undeleted' | 'email_permanently_deleted';
  userId: string;
  emailId: string;
  timestamp: string;
  metadata?: any;
}

export interface UserEvent {
  type: 'user_registered' | 'user_login' | 'user_logout' | 'user_settings_updated';
  userId: string;
  timestamp: string;
  metadata?: any;
}

export interface NotificationEvent {
  type: 'push_notification' | 'email_notification' | 'sms_notification';
  userId: string;
  title: string;
  message: string;
  timestamp: string;
  metadata?: any;
}

// Create singleton instance
export const kafkaService = new KafkaService();

// Graceful shutdown
process.on('SIGTERM', async () => {
  await kafkaService.disconnect();
});

process.on('SIGINT', async () => {
  await kafkaService.disconnect();
});
