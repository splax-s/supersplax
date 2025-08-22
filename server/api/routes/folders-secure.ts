import express from 'express';
import { PrismaClient } from '@prisma/client';
import { 
  authenticateToken, 
  sanitizeInput,
  generalLimiter 
} from '../../middleware/security';
import { logger } from '../../utils/logger';

const router = express.Router();
const prisma = new PrismaClient();

// Apply authentication to all folder routes
router.use(authenticateToken);
router.use(sanitizeInput);
router.use(generalLimiter);

// Get all folders for user
router.get('/', async (req, res) => {
  try {
    const user = (req as any).user;

    const folders = await prisma.folder.findMany({
      where: { userId: user.id },
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: {
            emails: true
          }
        }
      }
    });

    res.json({ folders });

  } catch (error) {
    logger.error('Get folders error:', error);
    res.status(500).json({
      error: 'Failed to retrieve folders',
      code: 'GET_FOLDERS_ERROR'
    });
  }
});

// Create new folder
router.post('/', async (req, res) => {
  try {
    const user = (req as any).user;
    const { name, color } = req.body;

    // Validate folder name
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return res.status(400).json({
        error: 'Folder name is required',
        code: 'MISSING_NAME'
      });
    }

    // Sanitize folder name
    const sanitizedName = name.trim().substring(0, 50);

    // Check for reserved folder names
    const reservedNames = ['inbox', 'sent', 'drafts', 'trash', 'spam', 'outbox'];
    if (reservedNames.includes(sanitizedName.toLowerCase())) {
      return res.status(400).json({
        error: 'Cannot use reserved folder name',
        code: 'RESERVED_NAME'
      });
    }

    // Check if folder already exists
    const existingFolder = await prisma.folder.findFirst({
      where: {
        userId: user.id,
        name: {
          equals: sanitizedName,
          mode: 'insensitive'
        }
      }
    });

    if (existingFolder) {
      return res.status(409).json({
        error: 'Folder with this name already exists',
        code: 'FOLDER_EXISTS'
      });
    }

    // Check folder limit (prevent abuse)
    const folderCount = await prisma.folder.count({
      where: { userId: user.id }
    });

    if (folderCount >= 50) {
      return res.status(400).json({
        error: 'Maximum folder limit reached (50 folders)',
        code: 'FOLDER_LIMIT_EXCEEDED'
      });
    }

    // Validate color if provided
    let validatedColor = null;
    if (color && typeof color === 'string') {
      const colorRegex = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;
      if (colorRegex.test(color)) {
        validatedColor = color;
      }
    }

    const folder = await prisma.folder.create({
      data: {
        userId: user.id,
        name: sanitizedName,
        color: validatedColor
      }
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'FOLDER_CREATED',
        resource: folder.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        metadata: {
          folderName: sanitizedName
        }
      }
    });

    logger.info('Folder created', {
      folderId: folder.id,
      userId: user.id,
      folderName: sanitizedName
    });

    res.status(201).json({ folder });

  } catch (error) {
    logger.error('Create folder error:', error);
    res.status(500).json({
      error: 'Failed to create folder',
      code: 'CREATE_FOLDER_ERROR'
    });
  }
});

// Update folder
router.patch('/:folderId', async (req, res) => {
  try {
    const user = (req as any).user;
    const { folderId } = req.params;
    const { name, color } = req.body;

    // Check if folder exists and belongs to user
    const folder = await prisma.folder.findFirst({
      where: {
        id: folderId,
        userId: user.id
      }
    });

    if (!folder) {
      return res.status(404).json({
        error: 'Folder not found',
        code: 'FOLDER_NOT_FOUND'
      });
    }

    // Check if it's a system folder (cannot be renamed)
    const systemFolders = ['inbox', 'sent', 'drafts', 'trash', 'spam'];
    if (name && systemFolders.includes(folder.name.toLowerCase())) {
      return res.status(400).json({
        error: 'System folders cannot be renamed',
        code: 'SYSTEM_FOLDER'
      });
    }

    const updateData: any = {};

    // Validate and update name if provided
    if (name !== undefined) {
      if (!name || typeof name !== 'string' || name.trim().length === 0) {
        return res.status(400).json({
          error: 'Invalid folder name',
          code: 'INVALID_NAME'
        });
      }

      const sanitizedName = name.trim().substring(0, 50);

      // Check for reserved folder names
      const reservedNames = ['inbox', 'sent', 'drafts', 'trash', 'spam', 'outbox'];
      if (reservedNames.includes(sanitizedName.toLowerCase())) {
        return res.status(400).json({
          error: 'Cannot use reserved folder name',
          code: 'RESERVED_NAME'
        });
      }

      // Check if folder with new name already exists
      const existingFolder = await prisma.folder.findFirst({
        where: {
          userId: user.id,
          name: {
            equals: sanitizedName,
            mode: 'insensitive'
          },
          id: {
            not: folderId
          }
        }
      });

      if (existingFolder) {
        return res.status(409).json({
          error: 'Folder with this name already exists',
          code: 'FOLDER_EXISTS'
        });
      }

      updateData.name = sanitizedName;
    }

    // Validate and update color if provided
    if (color !== undefined) {
      if (color === null || color === '') {
        updateData.color = null;
      } else if (typeof color === 'string') {
        const colorRegex = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;
        if (colorRegex.test(color)) {
          updateData.color = color;
        } else {
          return res.status(400).json({
            error: 'Invalid color format',
            code: 'INVALID_COLOR'
          });
        }
      }
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        error: 'No valid updates provided',
        code: 'NO_UPDATES'
      });
    }

    const updatedFolder = await prisma.folder.update({
      where: { id: folderId },
      data: updateData
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'FOLDER_UPDATED',
        resource: folder.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        metadata: {
          oldName: folder.name,
          newName: updateData.name,
          oldColor: folder.color,
          newColor: updateData.color
        }
      }
    });

    res.json({ folder: updatedFolder });

  } catch (error) {
    logger.error('Update folder error:', error);
    res.status(500).json({
      error: 'Failed to update folder',
      code: 'UPDATE_FOLDER_ERROR'
    });
  }
});

// Delete folder
router.delete('/:folderId', async (req, res) => {
  try {
    const user = (req as any).user;
    const { folderId } = req.params;
    const { moveEmailsTo } = req.query;

    // Check if folder exists and belongs to user
    const folder = await prisma.folder.findFirst({
      where: {
        id: folderId,
        userId: user.id
      },
      include: {
        _count: {
          select: {
            emails: true
          }
        }
      }
    });

    if (!folder) {
      return res.status(404).json({
        error: 'Folder not found',
        code: 'FOLDER_NOT_FOUND'
      });
    }

    // Check if it's a system folder (cannot be deleted)
    const systemFolders = ['inbox', 'sent', 'drafts', 'trash', 'spam'];
    if (systemFolders.includes(folder.name.toLowerCase())) {
      return res.status(400).json({
        error: 'System folders cannot be deleted',
        code: 'SYSTEM_FOLDER'
      });
    }

    // If folder contains emails, handle them
    if (folder._count.emails > 0) {
      if (moveEmailsTo) {
        // Validate destination folder
        const destinationFolder = await prisma.folder.findFirst({
          where: {
            id: moveEmailsTo as string,
            userId: user.id
          }
        });

        if (!destinationFolder) {
          return res.status(400).json({
            error: 'Invalid destination folder',
            code: 'INVALID_DESTINATION'
          });
        }

        // Move emails to destination folder
        await prisma.email.updateMany({
          where: { folder: folder.name },
          data: { folder: destinationFolder.name }
        });
      } else {
        // Move emails to Inbox by default
        await prisma.email.updateMany({
          where: { folder: folder.name },
          data: { folder: 'inbox' }
        });
      }
    }

    // Delete the folder
    await prisma.folder.delete({
      where: { id: folderId }
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'FOLDER_DELETED',
        resource: folder.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        metadata: {
          folderName: folder.name,
          emailCount: folder._count.emails,
          moveEmailsTo: moveEmailsTo || 'inbox'
        }
      }
    });

    logger.info('Folder deleted', {
      folderId: folder.id,
      userId: user.id,
      folderName: folder.name,
      emailCount: folder._count.emails
    });

    res.json({ 
      message: 'Folder deleted successfully',
      emailsMoved: folder._count.emails,
      movedTo: moveEmailsTo || 'inbox'
    });

  } catch (error) {
    logger.error('Delete folder error:', error);
    res.status(500).json({
      error: 'Failed to delete folder',
      code: 'DELETE_FOLDER_ERROR'
    });
  }
});

// Move emails to folder
router.post('/:folderId/emails', async (req, res) => {
  try {
    const user = (req as any).user;
    const { folderId } = req.params;
    const { emailIds } = req.body;

    // Validate input
    if (!Array.isArray(emailIds) || emailIds.length === 0) {
      return res.status(400).json({
        error: 'Email IDs array is required',
        code: 'MISSING_EMAIL_IDS'
      });
    }

    // Limit batch size to prevent abuse
    if (emailIds.length > 100) {
      return res.status(400).json({
        error: 'Cannot move more than 100 emails at once',
        code: 'BATCH_SIZE_EXCEEDED'
      });
    }

    // Check if folder exists and belongs to user
    const folder = await prisma.folder.findFirst({
      where: {
        id: folderId,
        userId: user.id
      }
    });

    if (!folder) {
      return res.status(404).json({
        error: 'Folder not found',
        code: 'FOLDER_NOT_FOUND'
      });
    }

    // Verify user owns all emails
    const emailCount = await prisma.email.count({
      where: {
        id: { in: emailIds },
        OR: [
          { senderId: user.id },
          { 
            recipients: {
              some: { userId: user.id }
            }
          }
        ]
      }
    });

    if (emailCount !== emailIds.length) {
      return res.status(403).json({
        error: 'You do not have permission to move some of these emails',
        code: 'INSUFFICIENT_PERMISSIONS'
      });
    }

    // Move emails to folder
    const updateResult = await prisma.email.updateMany({
      where: {
        id: { in: emailIds }
      },
      data: {
        folder: folder.name
      }
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'EMAILS_MOVED_TO_FOLDER',
        resource: folder.id,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        metadata: {
          folderName: folder.name,
          emailCount: updateResult.count,
          emailIds: emailIds
        }
      }
    });

    res.json({ 
      message: `${updateResult.count} emails moved to ${folder.name}`,
      movedCount: updateResult.count
    });

  } catch (error) {
    logger.error('Move emails to folder error:', error);
    res.status(500).json({
      error: 'Failed to move emails to folder',
      code: 'MOVE_EMAILS_ERROR'
    });
  }
});

// Get emails in specific folder
router.get('/:folderId/emails', async (req, res) => {
  try {
    const user = (req as any).user;
    const { folderId } = req.params;
    const { page = 1, limit = 20 } = req.query;

    // Check if folder exists and belongs to user
    const folder = await prisma.folder.findFirst({
      where: {
        id: folderId,
        userId: user.id
      }
    });

    if (!folder) {
      return res.status(404).json({
        error: 'Folder not found',
        code: 'FOLDER_NOT_FOUND'
      });
    }

    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit as string) || 20));
    const skip = (pageNum - 1) * limitNum;

    // Get emails in folder
    const [emails, total] = await Promise.all([
      prisma.email.findMany({
        where: {
          folder: folder.name,
          OR: [
            { senderId: user.id },
            { 
              recipients: {
                some: { userId: user.id }
              }
            }
          ]
        },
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
            where: { userId: user.id },
            select: {
              type: true,
              isRead: true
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
          _count: {
            select: {
              attachments: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum
      }),
      prisma.email.count({
        where: {
          folder: folder.name,
          OR: [
            { senderId: user.id },
            { 
              recipients: {
                some: { userId: user.id }
              }
            }
          ]
        }
      })
    ]);

    res.json({
      folder: folder,
      emails,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        hasMore: total > pageNum * limitNum,
        totalPages: Math.ceil(total / limitNum)
      }
    });

  } catch (error) {
    logger.error('Get folder emails error:', error);
    res.status(500).json({
      error: 'Failed to retrieve folder emails',
      code: 'GET_FOLDER_EMAILS_ERROR'
    });
  }
});

export default router;
