import { createServer } from 'net';
import { EventEmitter } from 'events';
import dotenv from 'dotenv';
import { logger } from '../utils/logger';
import { SMTPServer } from './smtp/smtpServer';
import { IMAPServer } from './imap/imapServer';
import { EmailProcessor } from './services/emailProcessor';
import { SpamFilter } from './services/spamFilter';

dotenv.config();

class MailServer extends EventEmitter {
  private smtpServer: SMTPServer;
  private imapServer: IMAPServer;
  private emailProcessor: EmailProcessor;
  private spamFilter: SpamFilter;

  constructor() {
    super();
    this.emailProcessor = new EmailProcessor();
    this.spamFilter = new SpamFilter();
    this.smtpServer = new SMTPServer(this.emailProcessor, this.spamFilter);
    this.imapServer = new IMAPServer();
  }

  async start() {
    try {
      // Start SMTP server
      await this.smtpServer.start();
      logger.info(`SMTP server started on port ${process.env.SMTP_PORT || 587}`);

      // Start IMAP server
      await this.imapServer.start();
      logger.info(`IMAP server started on port ${process.env.IMAP_PORT || 993}`);

      // Setup event listeners
      this.setupEventListeners();

      logger.info('Mail server started successfully');
    } catch (error) {
      logger.error('Failed to start mail server:', error);
      throw error;
    }
  }

  async stop() {
    try {
      await this.smtpServer.stop();
      await this.imapServer.stop();
      logger.info('Mail server stopped');
    } catch (error) {
      logger.error('Error stopping mail server:', error);
      throw error;
    }
  }

  private setupEventListeners() {
    this.smtpServer.on('email:received', (email) => {
      this.emit('email:received', email);
    });

    this.smtpServer.on('email:sent', (email) => {
      this.emit('email:sent', email);
    });

    this.imapServer.on('client:connected', (clientInfo) => {
      logger.info('IMAP client connected:', clientInfo);
    });

    this.imapServer.on('client:disconnected', (clientInfo) => {
      logger.info('IMAP client disconnected:', clientInfo);
    });
  }
}

// Start the mail server
const mailServer = new MailServer();

mailServer.start().catch((error) => {
  logger.error('Failed to start mail server:', error);
  process.exit(1);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('Received SIGTERM, shutting down mail server gracefully');
  await mailServer.stop();
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('Received SIGINT, shutting down mail server gracefully');
  await mailServer.stop();
  process.exit(0);
});

export default mailServer;
