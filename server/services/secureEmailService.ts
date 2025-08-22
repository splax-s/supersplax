import { PrismaClient } from '@prisma/client';
import * as nodemailer from 'nodemailer';
import crypto from 'crypto';
import { logger } from '../utils/logger';
import { kafkaService } from './kafkaService';

const prisma = new PrismaClient();

interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
  size: number;
}

interface SendEmailOptions {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  htmlContent?: string;
  textContent?: string;
  attachments?: EmailAttachment[];
  priority?: 'high' | 'normal' | 'low';
  readReceipt?: boolean;
  encrypt?: boolean;
}

interface EmailFilters {
  folder?: string;
  isRead?: boolean;
  isStarred?: boolean;
  hasAttachments?: boolean;
  fromDate?: Date;
  toDate?: Date;
  search?: string;
  labels?: string[];
  priority?: string;
}

class SecureEmailService {
  private transporter: nodemailer.Transporter;
  private encryptionKey: string;

  constructor() {
    // Initialize SMTP transporter
    this.transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'localhost',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      tls: {
        rejectUnauthorized: false // For development
      }
    });

    // Initialize encryption key
    this.encryptionKey = process.env.EMAIL_ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
  }

  // Send email with security features
  async sendEmail(userId: string, options: SendEmailOptions): Promise<{ success: boolean; emailId?: string; error?: string }> {
    try {
      // Security validations
      if (!this.validateEmailAddresses([...options.to, ...(options.cc || []), ...(options.bcc || [])])) {
        return { success: false, error: 'Invalid email addresses detected' };
      }

      if (!this.validateEmailContent(options.subject, options.htmlContent, options.textContent)) {
        return { success: false, error: 'Email content contains prohibited content' };
      }

      // Check attachment limits
      if (options.attachments && !this.validateAttachments(options.attachments)) {
        return { success: false, error: 'Attachments exceed size or security limits' };
      }

      // Get user info
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, firstName: true, lastName: true, isActive: true }
      });

      if (!user || !user.isActive) {
        return { success: false, error: 'Sender account not found or inactive' };
      }

      // Create email record in database
      const emailRecord = await prisma.email.create({
        data: {
          subject: options.subject,
          htmlContent: options.encrypt ? this.encryptContent(options.htmlContent || '') : options.htmlContent,
          textContent: options.encrypt ? this.encryptContent(options.textContent || '') : options.textContent,
          senderId: userId,
          priority: options.priority || 'normal',
          hasAttachments: (options.attachments?.length || 0) > 0,
          isEncrypted: options.encrypt || false,
          sentAt: new Date(),
          recipients: {
            createMany: {
              data: [
                ...options.to.map(email => ({ email, type: 'TO' as const })),
                ...(options.cc || []).map(email => ({ email, type: 'CC' as const })),
                ...(options.bcc || []).map(email => ({ email, type: 'BCC' as const }))
              ]
            }
          }
        },
        include: {
          recipients: true,
          attachments: true
        }
      });

      // Process attachments
      if (options.attachments) {
        await this.processAttachments(emailRecord.id, options.attachments);
      }

      // Prepare email for sending
      const mailOptions = {
        from: `${user.firstName} ${user.lastName} <${user.email}>`,
        to: options.to.join(', '),
        cc: options.cc?.join(', '),
        bcc: options.bcc?.join(', '),
        subject: options.subject,
        html: options.htmlContent,
        text: options.textContent,
        attachments: options.attachments?.map(att => ({
          filename: att.filename,
          content: att.content,
          contentType: att.contentType
        })),
        headers: {
          'X-Priority': this.getPriorityHeader(options.priority || 'normal'),
          'X-Mailer': 'SuperSplax Mail Server',
          'X-Email-ID': emailRecord.id
        }
      };

      // Send email
      const result = await this.transporter.sendMail(mailOptions);

      // Update email with message ID
      await prisma.email.update({
        where: { id: emailRecord.id },
        data: { 
          messageId: result.messageId,
          status: 'SENT'
        }
      });

      // Create inbox entries for recipients
      await this.createInboxEntries(emailRecord.id, options.to, options.cc, options.bcc);

      // Publish email event to Kafka
      await kafkaService.publishEmailEvent({
        type: 'email_sent',
        userId,
        emailId: emailRecord.id,
        timestamp: new Date().toISOString(),
        metadata: {
          recipients: options.to.length + (options.cc?.length || 0) + (options.bcc?.length || 0),
          hasAttachments: (options.attachments?.length || 0) > 0,
          priority: options.priority || 'normal'
        }
      });

      logger.info(`Email sent successfully`, {
        emailId: emailRecord.id,
        senderId: userId,
        recipients: options.to.length + (options.cc?.length || 0) + (options.bcc?.length || 0)
      });

      return { success: true, emailId: emailRecord.id };

    } catch (error) {
      logger.error('Failed to send email:', error);
      return { success: false, error: 'Failed to send email' };
    }
  }

  // Get emails with advanced filtering and security
  async getEmails(
    userId: string, 
    filters: EmailFilters = {}, 
    page: number = 1, 
    limit: number = 20
  ): Promise<{ emails: any[]; total: number; hasMore: boolean }> {
    try {
      const offset = (page - 1) * limit;

      // Build where clause
      const whereClause: any = {
        OR: [
          { senderId: userId },
          { 
            recipients: {
              some: { 
                userId: userId 
              }
            }
          }
        ]
      };

      // Apply filters
      if (filters.folder) {
        whereClause.folder = filters.folder;
      }

      if (filters.isRead !== undefined) {
        whereClause.isRead = filters.isRead;
      }

      if (filters.isStarred !== undefined) {
        whereClause.isStarred = filters.isStarred;
      }

      if (filters.hasAttachments !== undefined) {
        whereClause.hasAttachments = filters.hasAttachments;
      }

      if (filters.fromDate || filters.toDate) {
        whereClause.createdAt = {};
        if (filters.fromDate) {
          whereClause.createdAt.gte = filters.fromDate;
        }
        if (filters.toDate) {
          whereClause.createdAt.lte = filters.toDate;
        }
      }

      if (filters.search) {
        const searchTerm = filters.search.toLowerCase();
        whereClause.OR = [
          { subject: { contains: searchTerm, mode: 'insensitive' } },
          { textContent: { contains: searchTerm, mode: 'insensitive' } }
        ];
      }

      if (filters.priority) {
        whereClause.priority = filters.priority;
      }

      // Get total count
      const total = await prisma.email.count({ where: whereClause });

      // Get emails
      const emails = await prisma.email.findMany({
        where: whereClause,
        include: {
          sender: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              username: true
            }
          },
          recipients: {
            include: {
              user: {
                select: {
                  id: true,
                  email: true,
                  firstName: true,
                  lastName: true,
                  username: true
                }
              }
            }
          },
          attachments: {
            select: {
              id: true,
              filename: true,
              size: true,
              contentType: true
            }
          },
          labels: {
            include: {
              label: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit
      });

      // Decrypt content if encrypted and user has access
      const processedEmails = emails.map(email => {
        if (email.isEncrypted) {
          return {
            ...email,
            htmlContent: email.htmlContent ? this.decryptContent(email.htmlContent) : null,
            textContent: email.textContent ? this.decryptContent(email.textContent) : null
          };
        }
        return email;
      });

      return {
        emails: processedEmails,
        total,
        hasMore: total > offset + limit
      };

    } catch (error) {
      logger.error('Failed to get emails:', error);
      throw new Error('Failed to retrieve emails');
    }
  }

  // Mark email as read with security checks
  async markAsRead(userId: string, emailId: string): Promise<boolean> {
    try {
      // Verify user has access to this email
      const email = await prisma.email.findFirst({
        where: {
          id: emailId,
          OR: [
            { senderId: userId },
            { 
              recipients: {
                some: { userId: userId }
              }
            }
          ]
        }
      });

      if (!email) {
        return false;
      }

      // Update read status
      await prisma.email.update({
        where: { id: emailId },
        data: { 
          isRead: true,
          readAt: new Date()
        }
      });

      // Publish read event
      await kafkaService.publishEmailEvent({
        type: 'email_read',
        userId,
        emailId,
        timestamp: new Date().toISOString()
      });

      return true;
    } catch (error) {
      logger.error('Failed to mark email as read:', error);
      return false;
    }
  }

  // Delete email with security checks
  async deleteEmail(userId: string, emailId: string, hardDelete: boolean = false): Promise<boolean> {
    try {
      // Verify user has access to this email
      const email = await prisma.email.findFirst({
        where: {
          id: emailId,
          OR: [
            { senderId: userId },
            { 
              recipients: {
                some: { userId: userId }
              }
            }
          ]
        }
      });

      if (!email) {
        return false;
      }

      if (hardDelete) {
        // Permanently delete email and all associated data
        await prisma.email.delete({
          where: { id: emailId }
        });
      } else {
        // Soft delete - move to trash
        await prisma.email.update({
          where: { id: emailId },
          data: { 
            folder: 'trash',
            deletedAt: new Date()
          }
        });
      }

      // Publish delete event
      await kafkaService.publishEmailEvent({
        type: 'email_deleted',
        userId,
        emailId,
        timestamp: new Date().toISOString(),
        metadata: { hardDelete }
      });

      return true;
    } catch (error) {
      logger.error('Failed to delete email:', error);
      return false;
    }
  }

  // Security validation methods
  private validateEmailAddresses(emails: string[]): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    
    for (const email of emails) {
      if (!emailRegex.test(email)) {
        return false;
      }
      
      // Check for potentially malicious domains
      const domain = email.split('@')[1].toLowerCase();
      const blockedDomains = ['tempmail.org', '10minutemail.com', 'guerrillamail.com'];
      
      if (blockedDomains.includes(domain)) {
        logger.warn(`Blocked email to suspicious domain: ${domain}`);
        return false;
      }
    }
    
    return true;
  }

  private validateEmailContent(subject?: string, htmlContent?: string, textContent?: string): boolean {
    const prohibitedPatterns = [
      /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
      /javascript:/gi,
      /vbscript:/gi,
      /on\w+\s*=/gi,
      /<iframe/gi,
      /<object/gi,
      /<embed/gi
    ];

    const contentToCheck = [subject, htmlContent, textContent].filter(Boolean).join(' ');

    for (const pattern of prohibitedPatterns) {
      if (pattern.test(contentToCheck)) {
        logger.warn('Email content blocked due to security policy');
        return false;
      }
    }

    return true;
  }

  private validateAttachments(attachments: EmailAttachment[]): boolean {
    const maxTotalSize = 25 * 1024 * 1024; // 25MB total
    const maxSingleSize = 10 * 1024 * 1024; // 10MB per file
    const allowedTypes = [
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'application/pdf', 'text/plain', 'text/csv',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ];

    let totalSize = 0;

    for (const attachment of attachments) {
      // Check individual file size
      if (attachment.size > maxSingleSize) {
        return false;
      }

      // Check content type
      if (!allowedTypes.includes(attachment.contentType)) {
        return false;
      }

      // Check for dangerous file extensions
      const dangerousExtensions = ['.exe', '.bat', '.cmd', '.scr', '.vbs', '.js'];
      const fileExtension = attachment.filename.toLowerCase().substring(attachment.filename.lastIndexOf('.'));
      
      if (dangerousExtensions.includes(fileExtension)) {
        return false;
      }

      totalSize += attachment.size;
    }

    return totalSize <= maxTotalSize;
  }

  private async processAttachments(emailId: string, attachments: EmailAttachment[]): Promise<void> {
    for (const attachment of attachments) {
      // Store attachment securely
      const attachmentRecord = await prisma.attachment.create({
        data: {
          emailId,
          filename: attachment.filename,
          contentType: attachment.contentType,
          size: attachment.size,
          content: attachment.content,
          uploadedAt: new Date()
        }
      });

      logger.info(`Attachment processed: ${attachment.filename}`, {
        emailId,
        attachmentId: attachmentRecord.id,
        size: attachment.size
      });
    }
  }

  private async createInboxEntries(emailId: string, to: string[], cc?: string[], bcc?: string[]): Promise<void> {
    const allRecipients = [...to, ...(cc || []), ...(bcc || [])];

    for (const email of allRecipients) {
      // Find user by email
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true }
      });

      if (user) {
        // Create inbox entry for user
        await prisma.userEmail.create({
          data: {
            userId: user.id,
            emailId,
            folder: 'inbox',
            isRead: false,
            receivedAt: new Date()
          }
        });
      }
    }
  }

  private encryptContent(content: string): string {
    const algorithm = 'aes-256-gcm';
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipher(algorithm, this.encryptionKey);
    
    let encrypted = cipher.update(content, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    return iv.toString('hex') + ':' + encrypted;
  }

  private decryptContent(encryptedContent: string): string {
    try {
      const algorithm = 'aes-256-gcm';
      const parts = encryptedContent.split(':');
      const iv = Buffer.from(parts[0], 'hex');
      const encrypted = parts[1];
      
      const decipher = crypto.createDecipher(algorithm, this.encryptionKey);
      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      
      return decrypted;
    } catch (error) {
      logger.error('Failed to decrypt content:', error);
      return '[Encrypted content - decryption failed]';
    }
  }

  private getPriorityHeader(priority: string): string {
    switch (priority) {
      case 'high': return '1 (Highest)';
      case 'low': return '5 (Lowest)';
      default: return '3 (Normal)';
    }
  }
}

export const secureEmailService = new SecureEmailService();
