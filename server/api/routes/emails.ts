import express from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { authenticateToken, AuthenticatedRequest } from '../../middleware/auth';
import { emailService } from '../../services/emailService';
import { kafkaService } from '../../services/kafkaService';
import { notificationService } from '../../services/notificationService';

const router = express.Router();
const prisma = new PrismaClient();

// Email validation schemas
const sendEmailSchema = z.object({
  to: z.array(z.string().email()),
  cc: z.array(z.string().email()).optional(),
  bcc: z.array(z.string().email()).optional(),
  subject: z.string().min(1),
  body: z.string(),
  htmlBody: z.string().optional(),
  priority: z.enum(['low', 'normal', 'high']).default('normal'),
});

const emailFilterSchema = z.object({
  folder: z.string().optional(),
  isRead: z.boolean().optional(),
  isStarred: z.boolean().optional(),
  search: z.string().optional(),
  page: z.number().min(1).default(1),
  limit: z.number().min(1).max(50).default(20),
});

//Get all emails with filtering
router.get('/', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { folder, isRead, isStarred, search, page, limit } = emailFilterSchema.parse({
      ...req.query,
      page: req.query.page ? parseInt(req.query.page as string) : 1,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 20,
      isRead: req.query.isRead ? req.query.isRead === 'true' : undefined,
      isStarred: req.query.isStarred ? req.query.isStarred === 'true' : undefined,
    });

    const userId = req.user!.id;
    const skip = (page - 1) * limit;

    let where: any = {
      deletedAt: null, // Only show non-deleted emails
    };

    // Handle different folder logic like Gmail
    if (folder === 'inbox') {
      // Inbox: Only emails received by the user (not sent by them)
      where.userEmails = {
        some: {
          userId: userId,
          folder: 'inbox',
          ...(isRead !== undefined && { isRead }),
          ...(isStarred !== undefined && { isStarred }),
        },
      };
      // Exclude emails sent by this user
      where.NOT = {
        senderId: userId,
      };
    } else if (folder === 'sent') {
      // Sent: Only emails sent by the user
      where.senderId = userId;
      where.userEmails = {
        some: {
          userId: userId,
          folder: 'sent',
        },
      };
    } else if (folder === 'starred') {
      // Starred: All emails (sent or received) that are starred by the user
      where.userEmails = {
        some: {
          userId: userId,
          isStarred: true,
          ...(isRead !== undefined && { isRead }),
        },
      };
    } else if (folder === 'trash') {
      // Trash: All emails moved to trash by the user
      where.userEmails = {
        some: {
          userId: userId,
          folder: 'trash',
          ...(isRead !== undefined && { isRead }),
          ...(isStarred !== undefined && { isStarred }),
        },
      };
    } else if (folder === 'archive') {
      // Archive: All emails archived by the user
      where.userEmails = {
        some: {
          userId: userId,
          folder: 'archive',
          ...(isRead !== undefined && { isRead }),
          ...(isStarred !== undefined && { isStarred }),
        },
      };
    } else if (folder) {
      // Custom folder
      where.userEmails = {
        some: {
          userId: userId,
          folder: folder,
          ...(isRead !== undefined && { isRead }),
          ...(isStarred !== undefined && { isStarred }),
        },
      };
    } else {
      // All emails accessible by the user (sent or received)
      where.OR = [
        { senderId: userId }, // Emails sent by user
        { userEmails: { some: { userId } } }, // Emails received by user
      ];
      if (isRead !== undefined || isStarred !== undefined) {
        where.userEmails = {
          some: {
            userId: userId,
            ...(isRead !== undefined && { isRead }),
            ...(isStarred !== undefined && { isStarred }),
          },
        };
      }
    }

    // Search filtering
    if (search) {
      where.OR = [
        { subject: { contains: search, mode: 'insensitive' } },
        { htmlContent: { contains: search, mode: 'insensitive' } },
        { textContent: { contains: search, mode: 'insensitive' } },
        { 
          sender: { 
            OR: [
              { email: { contains: search, mode: 'insensitive' } },
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } }
            ]
          }
        },
        {
          recipients: {
            some: {
              email: { contains: search, mode: 'insensitive' }
            }
          }
        }
      ];
    }

    const [emails, total] = await Promise.all([
      prisma.email.findMany({
        where,
        include: {
          attachments: {
            select: {
              id: true,
              filename: true,
              contentType: true,
              size: true,
              isInline: true,
            },
          },
          labels: {
            include: {
              label: {
                select: {
                  id: true,
                  name: true,
                  color: true,
                },
              },
            },
          },
          recipients: {
            select: {
              email: true,
              type: true,
            },
          },
          userEmails: {
            where: { userId },
            select: {
              folder: true,
              isRead: true,
              isStarred: true,
              receivedAt: true,
            },
          },
          sender: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.email.count({ where }),
    ]);

    res.json({
      emails: emails.map(email => {
        const userEmail = email.userEmails[0]; // Should be exactly one since we filter by userId
        
        // Format recipients by type
        const toRecipients = email.recipients.filter(r => r.type === 'TO').map(r => r.email);
        const ccRecipients = email.recipients.filter(r => r.type === 'CC').map(r => r.email);
        const bccRecipients = email.recipients.filter(r => r.type === 'BCC').map(r => r.email);
        
        return {
          ...email,
          // Override with user-specific data from UserEmail table
          folder: userEmail?.folder || 'inbox',
          isRead: userEmail?.isRead || false,
          isStarred: userEmail?.isStarred || false,
          receivedAt: userEmail?.receivedAt || email.createdAt,
          labels: email.labels.map(le => le.label),
          attachments: email.attachments,
          // Format sender information for frontend compatibility
          from: email.sender ? `${email.sender.firstName} ${email.sender.lastName} <${email.sender.email}>` : 'Unknown Sender',
          to: toRecipients,
          cc: ccRecipients,
          bcc: bccRecipients,
          sender: email.sender,
          // Ensure body content is available
          body: email.textContent || email.htmlContent || '',
          // Remove the junction table data from response
          userEmails: undefined,
          recipients: undefined,
        };
      }),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
});

// Send email (POST to root path)
router.post('/', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const emailData = sendEmailSchema.parse(req.body);
    const userId = req.user!.id;
    
    // Create a simple email in the database for now
    const email = await prisma.email.create({
      data: {
        subject: emailData.subject,
        htmlContent: emailData.htmlBody || `<p>${emailData.body}</p>`,
        textContent: emailData.body,
        senderId: userId,
        isDraft: false,
        status: 'SENT',
        sentAt: new Date(),
      },
    });

    // Create UserEmail relationship  
    await prisma.userEmail.create({
      data: {
        userId: userId,
        emailId: email.id,
        folder: 'sent',
        isRead: true,
        isStarred: false,
      },
    });

    // Create recipients
    if (emailData.to && emailData.to.length > 0) {
      await prisma.emailRecipient.createMany({
        data: emailData.to.map(emailAddr => ({
          emailId: email.id,
          email: emailAddr,
          type: 'TO',
        })),
      });
    }

    res.status(201).json({
      id: email.id,
      subject: email.subject,
      status: 'sent',
      message: 'Email sent successfully',
    });
  } catch (error) {
    next(error);
  }
});

// Get single email
router.get('/:id', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const email = await prisma.email.findFirst({
      where: {
        id,
        OR: [
          { senderId: userId },
          { userEmails: { some: { userId } } },
        ],
        deletedAt: null,
      },
      include: {
        attachments: {
          select: {
            id: true,
            filename: true,
            contentType: true,
            size: true,
            isInline: true,
          },
        },
        labels: {
          include: {
            label: {
              select: {
                id: true,
                name: true,
                color: true,
              },
            },
          },
        },
        recipients: {
          select: {
            email: true,
            type: true,
          },
        },
        userEmails: {
          where: { userId },
          select: {
            folder: true,
            isRead: true,
            isStarred: true,
            receivedAt: true,
          },
        },
        sender: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    if (!email) {
      return res.status(404).json({ error: 'Email not found' });
    }

    const userEmail = email.userEmails[0];

    // Mark as read if not already
    if (userEmail && !userEmail.isRead) {
      await prisma.userEmail.update({
        where: { 
          userId_emailId: {
            userId,
            emailId: id,
          },
        },
        data: { isRead: true },
      });

      // Publish email read event to Kafka
      await kafkaService.publishEmailEvent({
        type: 'email_read',
        userId,
        emailId: id,
        timestamp: new Date().toISOString(),
        metadata: {
          subject: email.subject,
          from: email.sender?.email,
          readAt: new Date().toISOString(),
        },
      });
    }

    // Format recipients by type
    const toRecipients = email.recipients.filter(r => r.type === 'TO').map(r => r.email);
    const ccRecipients = email.recipients.filter(r => r.type === 'CC').map(r => r.email);
    const bccRecipients = email.recipients.filter(r => r.type === 'BCC').map(r => r.email);

    res.json({
      ...email,
      // Format for frontend compatibility
      from: email.sender ? `${email.sender.firstName} ${email.sender.lastName} <${email.sender.email}>` : 'Unknown Sender',
      to: toRecipients,
      cc: ccRecipients,
      bcc: bccRecipients,
      body: email.textContent || email.htmlContent || '',
      folder: userEmail?.folder || 'inbox',
      isRead: userEmail?.isRead || false,
      isStarred: userEmail?.isStarred || false,
      receivedAt: userEmail?.receivedAt || email.createdAt,
      labels: email.labels.map(le => le.label),
      // Remove internal data
      userEmails: undefined,
      recipients: undefined,
    });
  } catch (error) {
    next(error);
  }
});

// Send email
router.post('/send', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const emailData = sendEmailSchema.parse(req.body);
    const userId = req.user!.id;
    
    // Get user information
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Validate recipient emails exist in the system
    const allRecipients = [
      ...(emailData.to || []),
      ...(emailData.cc || []),
      ...(emailData.bcc || [])
    ];
    const uniqueRecipients = [...new Set(allRecipients)];
    
    if (uniqueRecipients.length === 0) {
      return res.status(400).json({ error: 'At least one recipient is required' });
    }

    const existingUsers = await prisma.user.findMany({
      where: {
        email: {
          in: uniqueRecipients
        }
      },
      select: { id: true, email: true, firstName: true, lastName: true }
    });

    const existingEmails = existingUsers.map(user => user.email);
    const nonExistentEmails = uniqueRecipients.filter(email => !existingEmails.includes(email));
    
    if (nonExistentEmails.length > 0) {
      return res.status(400).json({ 
        error: 'Some recipient emails do not exist in the system',
        nonExistentEmails 
      });
    }

    // Use user's email directly (no need for separate email account)
    const fromEmail = user.email;
    const fromName = `${user.firstName} ${user.lastName}`;

    // Create email record in database
    const email = await prisma.email.create({
      data: {
        subject: emailData.subject,
        htmlContent: emailData.htmlBody || `<p>${emailData.body}</p>`,
        textContent: emailData.body,
        senderId: userId,
        priority: emailData.priority,
        isDraft: false,
        status: 'SENT',
        sentAt: new Date(),
        hasAttachments: false,
      },
    });

    // Create UserEmail relationship for sender (in sent folder)
    await prisma.userEmail.create({
      data: {
        userId: userId,
        emailId: email.id,
        folder: 'sent',
        isRead: true,
        isStarred: false,
      },
    });

    // Create recipients
    if (emailData.to && emailData.to.length > 0) {
      await prisma.emailRecipient.createMany({
        data: emailData.to.map(emailAddr => ({
          emailId: email.id,
          email: emailAddr,
          type: 'TO',
        })),
      });
    }

    if (emailData.cc && emailData.cc.length > 0) {
      await prisma.emailRecipient.createMany({
        data: emailData.cc.map(emailAddr => ({
          emailId: email.id,
          email: emailAddr,
          type: 'CC',
        })),
      });
    }

    if (emailData.bcc && emailData.bcc.length > 0) {
      await prisma.emailRecipient.createMany({
        data: emailData.bcc.map(emailAddr => ({
          emailId: email.id,
          email: emailAddr,
          type: 'BCC',
        })),
      });
    }

    // Create UserEmail entries for all recipients (in their inbox)
    const recipientUsers = existingUsers.filter(user => 
      uniqueRecipients.includes(user.email)
    );

    if (recipientUsers.length > 0) {
      await prisma.userEmail.createMany({
        data: recipientUsers.map(recipient => ({
          userId: recipient.id,
          emailId: email.id,
          folder: 'inbox',
          isRead: false,
          isStarred: false,
          receivedAt: new Date(),
        })),
      });
    }

    // For now, we'll simulate sending (in a real app, you'd integrate with SMTP)
    console.log(`📧 Email sent from ${fromEmail} to ${emailData.to.join(', ')}`);
    console.log(`Subject: ${emailData.subject}`);
    console.log(`Body: ${emailData.body}`);

    // Publish email sent event to Kafka
    await kafkaService.publishEmailEvent({
      type: 'email_sent',
      userId,
      emailId: email.id,
      timestamp: new Date().toISOString(),
      metadata: {
        from: fromEmail,
        to: emailData.to,
        cc: emailData.cc,
        bcc: emailData.bcc,
        subject: emailData.subject,
        sentAt: email.sentAt,
      },
    });

    // Send real-time notifications to recipients
    for (const recipientEmail of emailData.to) {
      await notificationService.notifyUserByEmail(recipientEmail, {
        type: 'email_received',
        data: {
          from: `${fromName} <${fromEmail}>`,
          subject: emailData.subject,
          body: emailData.body.substring(0, 100) + (emailData.body.length > 100 ? '...' : ''),
          receivedAt: new Date().toISOString(),
          emailId: email.id
        },
        emailId: email.id,
        timestamp: new Date().toISOString(),
        priority: 'high'
      });
    }

    // Notify sender of successful send
    notificationService.notifyUser(userId, {
      type: 'email_sent',
      userId,
      data: {
        subject: emailData.subject,
        to: emailData.to,
        sentAt: email.sentAt
      },
      emailId: email.id,
      timestamp: new Date().toISOString(),
      priority: 'normal'
    });

    res.json({ 
      message: 'Email sent successfully',
      email: {
        id: email.id,
        subject: email.subject,
        sentAt: email.sentAt,
        from: `${fromName} <${fromEmail}>`,
        to: emailData.to,
        cc: emailData.cc,
        bcc: emailData.bcc,
        body: emailData.body,
        textContent: email.textContent,
        htmlContent: email.htmlContent,
      },
      messageId: `${email.id}@supersplax.com`,
    });
  } catch (error) {
    next(error);
  }
});

// Update email properties (read status, starred, etc.)
router.patch('/:id', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    
    const updateData = z.object({
      isRead: z.boolean().optional(),
      isStarred: z.boolean().optional(),
      folder: z.string().optional(),
    }).parse(req.body);

    // Check if email exists and user has access
    const userEmail = await prisma.userEmail.findFirst({
      where: { emailId: id, userId },
      include: { email: true },
    });

    if (!userEmail || userEmail.email.deletedAt !== null) {
      return res.status(404).json({ error: 'Email not found' });
    }

    const updatedUserEmail = await prisma.userEmail.update({
      where: { id: userEmail.id },
      data: updateData,
    });

    res.json({ message: 'Email updated successfully', userEmail: updatedUserEmail });
  } catch (error) {
    next(error);
  }
});

// Mark emails as read/unread (bulk operation)
router.post('/mark-read', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { ids, isRead } = z.object({
      ids: z.array(z.string()),
      isRead: z.boolean().default(true),
    }).parse(req.body);

    const userId = req.user!.id;

    // Update multiple emails at once
    await prisma.userEmail.updateMany({
      where: {
        emailId: { in: ids },
        userId,
      },
      data: {
        isRead,
      },
    });

    // Publish email read events to Kafka
    for (const emailId of ids) {
      await kafkaService.publishEmailEvent({
        type: 'email_read',
        userId,
        emailId,
        timestamp: new Date().toISOString(),
        metadata: {
          isRead,
          action: isRead ? 'marked_read' : 'marked_unread',
          bulkOperation: true,
        },
      });
    }

    res.json({ 
      message: `${ids.length} email(s) marked as ${isRead ? 'read' : 'unread'}`,
      count: ids.length,
    });
  } catch (error) {
    next(error);
  }
});

// Toggle star status for emails (bulk operation)
router.post('/toggle-star', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { ids, isStarred } = z.object({
      ids: z.array(z.string()),
      isStarred: z.boolean(),
    }).parse(req.body);

    const userId = req.user!.id;

    // Update multiple emails at once
    await prisma.userEmail.updateMany({
      where: {
        emailId: { in: ids },
        userId,
      },
      data: {
        isStarred,
      },
    });

    // Publish email starred events to Kafka
    for (const emailId of ids) {
      await kafkaService.publishEmailEvent({
        type: 'email_starred',
        userId,
        emailId,
        timestamp: new Date().toISOString(),
        metadata: {
          isStarred,
          action: isStarred ? 'starred' : 'unstarred',
        },
      });
    }

    res.json({ 
      message: `${ids.length} email(s) ${isStarred ? 'starred' : 'unstarred'}`,
      count: ids.length,
    });
  } catch (error) {
    next(error);
  }
});

// Move emails to folder (bulk operation)
router.post('/move-folder', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { ids, folderId } = z.object({
      ids: z.array(z.string()),
      folderId: z.string(),
    }).parse(req.body);

    const userId = req.user!.id;

    // Update multiple emails at once
    await prisma.userEmail.updateMany({
      where: {
        emailId: { in: ids },
        userId,
      },
      data: {
        folder: folderId,
      },
    });

    res.json({ 
      message: `${ids.length} email(s) moved to ${folderId}`,
      count: ids.length,
    });
  } catch (error) {
    next(error);
  }
});

// Archive emails (bulk operation)
router.post('/archive', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { ids } = z.object({
      ids: z.array(z.string()),
    }).parse(req.body);

    const userId = req.user!.id;

    // Move emails to archive folder
    await prisma.userEmail.updateMany({
      where: {
        emailId: { in: ids },
        userId,
      },
      data: {
        folder: 'archive',
      },
    });

    // Publish archive events to Kafka
    for (const emailId of ids) {
      await kafkaService.publishEmailEvent({
        type: 'email_archived',
        userId,
        emailId,
        timestamp: new Date().toISOString(),
        metadata: {
          action: 'archived',
          folder: 'archive',
        },
      });
    }

    res.json({ 
      message: `${ids.length} email(s) archived`,
      count: ids.length,
    });
  } catch (error) {
    next(error);
  }
});

// Restore emails from archive (move back to inbox)
router.post('/restore', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { ids } = z.object({
      ids: z.array(z.string()),
    }).parse(req.body);

    const userId = req.user!.id;

    // Move emails back to inbox
    await prisma.userEmail.updateMany({
      where: {
        emailId: { in: ids },
        userId,
        folder: 'archive', // Only restore from archive
      },
      data: {
        folder: 'inbox',
      },
    });

    // Publish restore events to Kafka
    for (const emailId of ids) {
      await kafkaService.publishEmailEvent({
        type: 'email_restored',
        userId,
        emailId,
        timestamp: new Date().toISOString(),
        metadata: {
          action: 'restored',
          fromFolder: 'archive',
          toFolder: 'inbox',
        },
      });
    }

    res.json({ 
      message: `${ids.length} email(s) restored to inbox`,
      count: ids.length,
    });
  } catch (error) {
    next(error);
  }
});

// Restore from trash (undelete)
router.post('/undelete', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { ids } = z.object({
      ids: z.array(z.string()),
    }).parse(req.body);

    const userId = req.user!.id;

    // Move emails back to inbox from trash
    await prisma.userEmail.updateMany({
      where: {
        emailId: { in: ids },
        userId,
        folder: 'trash', // Only restore from trash
      },
      data: {
        folder: 'inbox',
      },
    });

    // Publish undelete events to Kafka
    for (const emailId of ids) {
      await kafkaService.publishEmailEvent({
        type: 'email_undeleted',
        userId,
        emailId,
        timestamp: new Date().toISOString(),
        metadata: {
          action: 'undeleted',
          fromFolder: 'trash',
          toFolder: 'inbox',
        },
      });
    }

    res.json({ 
      message: `${ids.length} email(s) restored from trash`,
      count: ids.length,
    });
  } catch (error) {
    next(error);
  }
});

// Delete email (move to trash)
router.delete('/:id', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    // Check if user has access to this email
    const userEmail = await prisma.userEmail.findFirst({
      where: { emailId: id, userId },
      include: { email: true },
    });

    if (!userEmail || userEmail.email.deletedAt !== null) {
      return res.status(404).json({ error: 'Email not found' });
    }

    // If already in trash, permanently delete, otherwise move to trash
    if (userEmail.folder === 'trash') {
      // Permanent deletion - remove UserEmail entry
      await prisma.userEmail.delete({
        where: { id: userEmail.id },
      });

      // Publish permanent deletion event
      await kafkaService.publishEmailEvent({
        type: 'email_permanently_deleted',
        userId,
        emailId: id,
        timestamp: new Date().toISOString(),
        metadata: {
          action: 'permanently_deleted',
        },
      });

      res.json({ message: 'Email permanently deleted' });
    } else {
      // Move to trash folder
      await prisma.userEmail.update({
        where: { id: userEmail.id },
        data: { folder: 'trash' },
      });

      // Publish email deleted event to Kafka
      await kafkaService.publishEmailEvent({
        type: 'email_deleted',
        userId,
        emailId: id,
        timestamp: new Date().toISOString(),
        metadata: {
          action: 'moved_to_trash',
          fromFolder: userEmail.folder,
          subject: userEmail.email.subject,
          deletedAt: new Date().toISOString(),
        },
      });

      res.json({ message: 'Email moved to trash' });
    }
  } catch (error) {
    next(error);
  }
});

// Reply to email
router.post('/:id/reply', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { to, cc, bcc, subject, body, replyAll } = req.body;
    const userId = req.user.id;

    // Get original email
    const userEmail = await prisma.userEmail.findFirst({
      where: { emailId: id, userId },
      include: { email: true },
    });

    if (!userEmail) {
      return res.status(404).json({ error: 'Email not found' });
    }

    // Create reply
    const replyEmail = await prisma.email.create({
      data: {
        from: req.user.email,
        to: Array.isArray(to) ? to : [to],
        cc: cc || [],
        bcc: bcc || [],
        subject: subject || `Re: ${userEmail.email.subject}`,
        body,
        threadId: userEmail.email.threadId || userEmail.email.id,
        inReplyTo: userEmail.email.id,
        sentAt: new Date(),
      },
    });

    // Save to sender's sent folder
    await prisma.userEmail.create({
      data: {
        userId,
        emailId: replyEmail.id,
        folder: 'sent',
      },
    });

    // Publish reply event
    await kafkaService.publishEmailEvent({
      type: 'email_replied',
      userId,
      emailId: replyEmail.id,
      timestamp: new Date().toISOString(),
      metadata: {
        originalEmailId: id,
        replyAll,
        recipients: to,
      },
    });

    res.json({ success: true, emailId: replyEmail.id });
  } catch (error) {
    next(error);
  }
});

// Forward email
router.post('/:id/forward', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { to, cc, bcc, subject, body } = req.body;
    const userId = req.user.id;

    // Get original email
    const userEmail = await prisma.userEmail.findFirst({
      where: { emailId: id, userId },
      include: { email: true },
    });

    if (!userEmail) {
      return res.status(404).json({ error: 'Email not found' });
    }

    // Create forwarded email
    const forwardEmail = await prisma.email.create({
      data: {
        from: req.user.email,
        to: Array.isArray(to) ? to : [to],
        cc: cc || [],
        bcc: bcc || [],
        subject: subject || `Fwd: ${userEmail.email.subject}`,
        body,
        sentAt: new Date(),
      },
    });

    // Save to sender's sent folder
    await prisma.userEmail.create({
      data: {
        userId,
        emailId: forwardEmail.id,
        folder: 'sent',
      },
    });

    // Publish forward event
    await kafkaService.publishEmailEvent({
      type: 'email_forwarded',
      userId,
      emailId: forwardEmail.id,
      timestamp: new Date().toISOString(),
      metadata: {
        originalEmailId: id,
        recipients: to,
      },
    });

    res.json({ success: true, emailId: forwardEmail.id });
  } catch (error) {
    next(error);
  }
});

// Get email thread
router.get('/:id/thread', async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    // Get the email first
    const userEmail = await prisma.userEmail.findFirst({
      where: { emailId: id, userId },
      include: { email: true },
    });

    if (!userEmail) {
      return res.status(404).json({ error: 'Email not found' });
    }

    const threadId = userEmail.email.threadId || userEmail.email.id;

    // Get all emails in the thread
    const threadEmails = await prisma.email.findMany({
      where: {
        OR: [
          { id: threadId },
          { threadId },
        ],
      },
      include: {
        userEmails: {
          where: { userId },
        },
      },
      orderBy: { sentAt: 'asc' },
    });

    res.json(threadEmails.filter(email => email.userEmails.length > 0));
  } catch (error) {
    next(error);
  }
});

// Bulk operations
router.post('/bulk/delete', async (req, res, next) => {
  try {
    const { emailIds, permanent = false } = req.body;
    const userId = req.user.id;

    if (!Array.isArray(emailIds) || emailIds.length === 0) {
      return res.status(400).json({ error: 'Email IDs are required' });
    }

    if (permanent) {
      await prisma.userEmail.deleteMany({
        where: {
          emailId: { in: emailIds },
          userId,
          folder: 'trash',
        },
      });
    } else {
      await prisma.userEmail.updateMany({
        where: {
          emailId: { in: emailIds },
          userId,
        },
        data: { folder: 'trash' },
      });
    }

    // Publish bulk delete event
    await kafkaService.publishEmailEvent({
      type: 'emails_bulk_deleted',
      userId,
      timestamp: new Date().toISOString(),
      metadata: {
        emailIds,
        permanent,
        count: emailIds.length,
      },
    });

    res.json({ success: true, count: emailIds.length });
  } catch (error) {
    next(error);
  }
});

// Toggle important flag
router.patch('/:id/important', async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const userEmail = await prisma.userEmail.findFirst({
      where: { emailId: id, userId },
    });

    if (!userEmail) {
      return res.status(404).json({ error: 'Email not found' });
    }

    const updated = await prisma.userEmail.update({
      where: { id: userEmail.id },
      data: { important: !userEmail.important },
      include: { email: true },
    });

    // Publish important toggle event
    await kafkaService.publishEmailEvent({
      type: 'email_importance_toggled',
      userId,
      emailId: id,
      timestamp: new Date().toISOString(),
      metadata: {
        important: updated.important,
      },
    });

    res.json({ important: updated.important });
  } catch (error) {
    next(error);
  }
});

// Report spam
router.post('/:id/spam', async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const userEmail = await prisma.userEmail.findFirst({
      where: { emailId: id, userId },
    });

    if (!userEmail) {
      return res.status(404).json({ error: 'Email not found' });
    }

    await prisma.userEmail.update({
      where: { id: userEmail.id },
      data: { folder: 'spam' },
    });

    // Publish spam report event
    await kafkaService.publishEmailEvent({
      type: 'email_reported_spam',
      userId,
      emailId: id,
      timestamp: new Date().toISOString(),
      metadata: {
        action: 'reported_spam',
      },
    });

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// Mark as not spam
router.post('/:id/not-spam', async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const userEmail = await prisma.userEmail.findFirst({
      where: { emailId: id, userId },
    });

    if (!userEmail) {
      return res.status(404).json({ error: 'Email not found' });
    }

    await prisma.userEmail.update({
      where: { id: userEmail.id },
      data: { folder: 'inbox' },
    });

    // Publish not spam event
    await kafkaService.publishEmailEvent({
      type: 'email_marked_not_spam',
      userId,
      emailId: id,
      timestamp: new Date().toISOString(),
      metadata: {
        action: 'marked_not_spam',
      },
    });

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// Advanced search
router.get('/search', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const {
      q,
      folder,
      from,
      to,
      subject,
      hasAttachment,
      isRead,
      isStarred,
      isImportant,
      isArchived,
      dateFrom,
      dateTo,
      labels,
      page = '1',
      limit = '20',
    } = req.query;

    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);
    const skip = (pageNum - 1) * limitNum;

    // Build search conditions
    const whereConditions: any = {
      userId,
    };

    // Folder filter
    if (folder && folder !== 'all') {
      whereConditions.folder = folder;
    }

    // Email content filters
    const emailWhere: any = {};

    if (q) {
      emailWhere.OR = [
        { subject: { contains: q as string, mode: 'insensitive' } },
        { body: { contains: q as string, mode: 'insensitive' } },
      ];
    }

    if (from) {
      emailWhere.from = { contains: from as string, mode: 'insensitive' };
    }

    if (to) {
      emailWhere.OR = [
        ...(emailWhere.OR || []),
        { to: { has: to as string } },
        { cc: { has: to as string } },
        { bcc: { has: to as string } },
      ];
    }

    if (subject) {
      emailWhere.subject = { contains: subject as string, mode: 'insensitive' };
    }

    if (hasAttachment === 'true') {
      emailWhere.attachments = { not: { equals: [] } };
    }

    // Date filters
    if (dateFrom || dateTo) {
      emailWhere.sentAt = {};
      if (dateFrom) {
        emailWhere.sentAt.gte = new Date(dateFrom as string);
      }
      if (dateTo) {
        emailWhere.sentAt.lte = new Date(dateTo as string);
      }
    }

    // UserEmail filters
    if (isRead !== undefined) {
      whereConditions.read = isRead === 'true';
    }

    if (isStarred === 'true') {
      whereConditions.starred = true;
    }

    if (isImportant === 'true') {
      whereConditions.important = true;
    }

    if (isArchived === 'true') {
      whereConditions.folder = 'archive';
    }

    if (labels) {
      const labelArray = Array.isArray(labels) ? labels : [labels];
      whereConditions.labels = { hasSome: labelArray };
    }

    // Add email conditions if any
    if (Object.keys(emailWhere).length > 0) {
      whereConditions.email = emailWhere;
    }

    const [emails, total] = await Promise.all([
      prisma.userEmail.findMany({
        where: whereConditions,
        include: {
          email: true,
        },
        orderBy: { email: { sentAt: 'desc' } },
        skip,
        take: limitNum,
      }),
      prisma.userEmail.count({ where: whereConditions }),
    ]);

    // Publish search event
    await kafkaService.publishEmailEvent({
      type: 'email_search_performed',
      userId,
      timestamp: new Date().toISOString(),
      metadata: {
        query: q,
        filters: { folder, from, to, subject, hasAttachment, isRead, isStarred },
        resultCount: emails.length,
      },
    });

    res.json({
      emails: emails.map(userEmail => ({
        ...userEmail.email,
        read: userEmail.read,
        starred: userEmail.starred,
        important: userEmail.important,
        folder: userEmail.folder,
        labels: userEmail.labels,
      })),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
