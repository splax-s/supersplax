import express from 'express';
import multer from 'multer';
import { PrismaClient } from '@prisma/client';
import { 
  authenticateToken, 
  validateEmailOwnership, 
  emailLimiter,
  sanitizeInput,
  validateContentType 
} from '../../middleware/security';
import { secureEmailService } from '../../services/secureEmailService';
import { logger } from '../../utils/logger';
import { kafkaService } from '../../services/kafkaService';

const router = express.Router();
const prisma = new PrismaClient();

// Configure multer for file uploads with security restrictions
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB per file
    files: 5 // Maximum 5 files
  },
  fileFilter: (req, file, cb) => {
    // Allowed file types
    const allowedTypes = [
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'application/pdf', 'text/plain', 'text/csv',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ];

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type ${file.mimetype} not allowed`));
    }
  }
});

// Apply authentication to all email routes
router.use(authenticateToken);
router.use(sanitizeInput);

// Send email with security features
router.post('/send', emailLimiter, upload.array('attachments', 5), async (req, res) => {
  try {
    const user = (req as any).user;
    const { to, cc, bcc, subject, htmlContent, textContent, priority, readReceipt, encrypt } = req.body;

    // Validate required fields
    if (!to || !Array.isArray(to) || to.length === 0) {
      return res.status(400).json({
        error: 'At least one recipient is required',
        code: 'MISSING_RECIPIENTS'
      });
    }

    if (!subject || subject.trim().length === 0) {
      return res.status(400).json({
        error: 'Subject is required',
        code: 'MISSING_SUBJECT'
      });
    }

    if (!htmlContent && !textContent) {
      return res.status(400).json({
        error: 'Email content is required',
        code: 'MISSING_CONTENT'
      });
    }

    // Process attachments if any
    const attachments = [];
    if (req.files && Array.isArray(req.files)) {
      for (const file of req.files) {
        attachments.push({
          filename: file.originalname,
          content: file.buffer,
          contentType: file.mimetype,
          size: file.size
        });
      }
    }

    // Send email using secure email service
    const result = await secureEmailService.sendEmail(user.id, {
      from: user.email,
      to: Array.isArray(to) ? to : [to],
      cc: cc ? (Array.isArray(cc) ? cc : [cc]) : undefined,
      bcc: bcc ? (Array.isArray(bcc) ? bcc : [bcc]) : undefined,
      subject,
      htmlContent,
      textContent,
      attachments: attachments.length > 0 ? attachments : undefined,
      priority: priority || 'normal',
      readReceipt: readReceipt === 'true',
      encrypt: encrypt === 'true'
    });

    if (!result.success) {
      return res.status(400).json({
        error: result.error || 'Failed to send email',
        code: 'SEND_FAILED'
      });
    }

    // Create audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'EMAIL_SENT',
        resource: result.emailId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        metadata: {
          recipients: to.length + (cc?.length || 0) + (bcc?.length || 0),
          hasAttachments: attachments.length > 0,
          priority: priority || 'normal'
        }
      }
    });

    logger.info('Email sent successfully', {
      emailId: result.emailId,
      senderId: user.id,
      recipients: to.length + (cc?.length || 0) + (bcc?.length || 0),
      hasAttachments: attachments.length > 0
    });

    res.status(201).json({
      message: 'Email sent successfully',
      emailId: result.emailId
    });

  } catch (error) {
    logger.error('Send email error:', error);
    res.status(500).json({
      error: 'Failed to send email',
      code: 'SEND_ERROR'
    });
  }
});

// Get emails with advanced filtering and pagination
router.get('/', async (req, res) => {
  try {
    const user = (req as any).user;
    const {
      page = 1,
      limit = 20,
      folder,
      isRead,
      isStarred,
      hasAttachments,
      fromDate,
      toDate,
      search,
      labels,
      priority
    } = req.query;

    // Build filters object
    const filters: any = {};
    
    if (folder) filters.folder = folder as string;
    if (isRead !== undefined) filters.isRead = isRead === 'true';
    if (isStarred !== undefined) filters.isStarred = isStarred === 'true';
    if (hasAttachments !== undefined) filters.hasAttachments = hasAttachments === 'true';
    if (fromDate) filters.fromDate = new Date(fromDate as string);
    if (toDate) filters.toDate = new Date(toDate as string);
    if (search) filters.search = search as string;
    if (priority) filters.priority = priority as string;
    if (labels && typeof labels === 'string') {
      filters.labels = labels.split(',');
    }

    // Validate pagination parameters
    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit as string) || 20));

    const result = await secureEmailService.getEmails(user.id, filters, pageNum, limitNum);

    res.json({
      emails: result.emails,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: result.total,
        hasMore: result.hasMore,
        totalPages: Math.ceil(result.total / limitNum)
      }
    });

  } catch (error) {
    logger.error('Get emails error:', error);
    res.status(500).json({
      error: 'Failed to retrieve emails',
      code: 'GET_EMAILS_ERROR'
    });
  }
});

// Get specific email by ID
router.get('/:emailId', validateEmailOwnership, async (req, res) => {
  try {
    const user = (req as any).user;
    const email = (req as any).email;

    // Mark as read if not already read
    if (!email.isRead) {
      await secureEmailService.markAsRead(user.id, email.id);
    }

    // Get full email details
    const fullEmail = await prisma.email.findUnique({
      where: { id: email.id },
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
            contentType: true,
            isInline: true,
            contentId: true
          }
        },
        labels: {
          include: {
            label: true
          }
        }
      }
    });

    if (!fullEmail) {
      return res.status(404).json({
        error: 'Email not found',
        code: 'EMAIL_NOT_FOUND'
      });
    }

    // Create audit log for email access
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'EMAIL_VIEWED',
        resource: email.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      }
    });

    res.json({ email: fullEmail });

  } catch (error) {
    logger.error('Get email error:', error);
    res.status(500).json({
      error: 'Failed to retrieve email',
      code: 'GET_EMAIL_ERROR'
    });
  }
});

// Mark email as read
router.patch('/:emailId/read', validateEmailOwnership, async (req, res) => {
  try {
    const user = (req as any).user;
    const { emailId } = req.params;

    const success = await secureEmailService.markAsRead(user.id, emailId);

    if (!success) {
      return res.status(400).json({
        error: 'Failed to mark email as read',
        code: 'MARK_READ_FAILED'
      });
    }

    res.json({ message: 'Email marked as read' });

  } catch (error) {
    logger.error('Mark as read error:', error);
    res.status(500).json({
      error: 'Failed to mark email as read',
      code: 'MARK_READ_ERROR'
    });
  }
});

// Star/unstar email
router.patch('/:emailId/star', validateEmailOwnership, async (req, res) => {
  try {
    const user = (req as any).user;
    const { emailId } = req.params;
    const { starred } = req.body;

    await prisma.email.update({
      where: { id: emailId },
      data: { isStarred: starred === true }
    });

    // Publish star event
    await kafkaService.publishEmailEvent({
      type: 'email_starred',
      userId: user.id,
      emailId,
      timestamp: new Date().toISOString(),
      metadata: { starred: starred === true }
    });

    res.json({ message: starred ? 'Email starred' : 'Email unstarred' });

  } catch (error) {
    logger.error('Star email error:', error);
    res.status(500).json({
      error: 'Failed to update email star status',
      code: 'STAR_ERROR'
    });
  }
});

// Delete email (move to trash or permanent delete)
router.delete('/:emailId', validateEmailOwnership, async (req, res) => {
  try {
    const user = (req as any).user;
    const { emailId } = req.params;
    const { permanent } = req.query;

    const isHardDelete = permanent === 'true';
    const success = await secureEmailService.deleteEmail(user.id, emailId, isHardDelete);

    if (!success) {
      return res.status(400).json({
        error: 'Failed to delete email',
        code: 'DELETE_FAILED'
      });
    }

    // Create audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: isHardDelete ? 'EMAIL_PERMANENTLY_DELETED' : 'EMAIL_MOVED_TO_TRASH',
        resource: emailId,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      }
    });

    res.json({ 
      message: isHardDelete ? 'Email permanently deleted' : 'Email moved to trash' 
    });

  } catch (error) {
    logger.error('Delete email error:', error);
    res.status(500).json({
      error: 'Failed to delete email',
      code: 'DELETE_ERROR'
    });
  }
});

// Download attachment with security checks
router.get('/:emailId/attachments/:attachmentId', validateEmailOwnership, async (req, res) => {
  try {
    const user = (req as any).user;
    const { emailId, attachmentId } = req.params;

    const attachment = await prisma.attachment.findFirst({
      where: {
        id: attachmentId,
        emailId: emailId
      }
    });

    if (!attachment) {
      return res.status(404).json({
        error: 'Attachment not found',
        code: 'ATTACHMENT_NOT_FOUND'
      });
    }

    // Create audit log for attachment download
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'ATTACHMENT_DOWNLOADED',
        resource: attachment.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        metadata: {
          filename: attachment.filename,
          size: attachment.size,
          emailId: emailId
        }
      }
    });

    // Set appropriate headers
    res.setHeader('Content-Type', attachment.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${attachment.filename}"`);
    res.setHeader('Content-Length', attachment.size);

    // Send file content
    res.send(attachment.content);

  } catch (error) {
    logger.error('Download attachment error:', error);
    res.status(500).json({
      error: 'Failed to download attachment',
      code: 'DOWNLOAD_ERROR'
    });
  }
});

// Search emails with security and performance considerations
router.get('/search/:query', async (req, res) => {
  try {
    const user = (req as any).user;
    const { query } = req.params;
    const { page = 1, limit = 20 } = req.query;

    // Sanitize search query
    const sanitizedQuery = query.replace(/[^\w\s@.-]/g, '').substring(0, 100);

    if (sanitizedQuery.length < 3) {
      return res.status(400).json({
        error: 'Search query must be at least 3 characters long',
        code: 'QUERY_TOO_SHORT'
      });
    }

    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit as string) || 20));

    const filters = { search: sanitizedQuery };
    const result = await secureEmailService.getEmails(user.id, filters, pageNum, limitNum);

    // Create audit log for search
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'EMAIL_SEARCH',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        metadata: {
          query: sanitizedQuery,
          resultsCount: result.emails.length
        }
      }
    });

    res.json({
      query: sanitizedQuery,
      emails: result.emails,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: result.total,
        hasMore: result.hasMore,
        totalPages: Math.ceil(result.total / limitNum)
      }
    });

  } catch (error) {
    logger.error('Search emails error:', error);
    res.status(500).json({
      error: 'Search failed',
      code: 'SEARCH_ERROR'
    });
  }
});

export default router;
