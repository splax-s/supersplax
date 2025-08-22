import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import { 
  validatePassword, 
  handleFailedLogin, 
  resetFailedLoginAttempts,
  authLimiter,
  sanitizeInput,
  authenticateToken
} from '../../middleware/security';
import { logger } from '../../utils/logger';
import { kafkaService } from '../../services/kafkaService';

const router = express.Router();
const prisma = new PrismaClient();

// Apply rate limiting to auth routes
router.use(authLimiter);
router.use(sanitizeInput);

// Registration endpoint with enhanced security
router.post('/register', async (req, res) => {
  try {
    const { username, email, password, firstName, lastName } = req.body;

    // Validate required fields
    if (!username || !email || !password || !firstName || !lastName) {
      return res.status(400).json({
        error: 'All fields are required',
        code: 'MISSING_FIELDS'
      });
    }

    // Validate email format and domain
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        error: 'Invalid email format',
        code: 'INVALID_EMAIL'
      });
    }

    // Check if email ends with @supersplax.com
    if (!email.endsWith('@supersplax.com')) {
      return res.status(400).json({
        error: 'Only @supersplax.com email addresses are allowed',
        code: 'INVALID_DOMAIN'
      });
    }

    // Validate password strength
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        error: 'Password does not meet security requirements',
        code: 'WEAK_PASSWORD',
        details: passwordValidation.errors
      });
    }

    // Validate username format
    const usernameRegex = /^[a-zA-Z0-9._-]+$/;
    if (!usernameRegex.test(username) || username.length < 3 || username.length > 30) {
      return res.status(400).json({
        error: 'Username must be 3-30 characters and contain only letters, numbers, dots, underscores, and hyphens',
        code: 'INVALID_USERNAME'
      });
    }

    // Check if user already exists
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: email.toLowerCase() },
          { username: username.toLowerCase() }
        ]
      }
    });

    if (existingUser) {
      if (existingUser.email === email.toLowerCase()) {
        return res.status(409).json({
          error: 'Email address already registered',
          code: 'EMAIL_EXISTS'
        });
      } else {
        return res.status(409).json({
          error: 'Username already taken',
          code: 'USERNAME_EXISTS'
        });
      }
    }

    // Hash password
    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Generate email verification token
    const emailVerificationToken = crypto.randomBytes(32).toString('hex');

    // Create user
    const user = await prisma.user.create({
      data: {
        username: username.toLowerCase(),
        email: email.toLowerCase(),
        password: hashedPassword,
        firstName,
        lastName,
        emailVerified: false, // Require email verification
        settings: {
          create: {
            theme: 'light',
            language: 'en',
            readReceipts: true,
            showImages: false,
            conversationView: true
          }
        },
        folders: {
          createMany: {
            data: [
              { name: 'Inbox', type: 'inbox', isSystem: true, sortOrder: 1 },
              { name: 'Sent', type: 'sent', isSystem: true, sortOrder: 2 },
              { name: 'Drafts', type: 'drafts', isSystem: true, sortOrder: 3 },
              { name: 'Trash', type: 'trash', isSystem: true, sortOrder: 4 },
              { name: 'Spam', type: 'spam', isSystem: true, sortOrder: 5 }
            ]
          }
        }
      },
      select: {
        id: true,
        username: true,
        email: true,
        firstName: true,
        lastName: true,
        emailVerified: true,
        createdAt: true
      }
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'USER_REGISTERED',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        metadata: {
          email: user.email,
          username: user.username
        }
      }
    });

    // Publish user registration event
    await kafkaService.publishUserEvent({
      type: 'user_registered',
      userId: user.id,
      timestamp: new Date().toISOString(),
      metadata: {
        email: user.email,
        username: user.username
      }
    });

    logger.info('User registered successfully', {
      userId: user.id,
      email: user.email,
      username: user.username,
      ip: req.ip
    });

    res.status(201).json({
      message: 'Account created successfully',
      user,
      requiresEmailVerification: true
    });

  } catch (error) {
    logger.error('Registration error:', error);
    res.status(500).json({
      error: 'Failed to create account',
      code: 'REGISTRATION_FAILED'
    });
  }
});

// Login endpoint with enhanced security
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        error: 'Email and password are required',
        code: 'MISSING_CREDENTIALS'
      });
    }

    // Find user
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      select: {
        id: true,
        email: true,
        username: true,
        password: true,
        firstName: true,
        lastName: true,
        isActive: true,
        failedLoginAttempts: true,
        lockedUntil: true,
        emailVerified: true,
        twoFactorEnabled: true,
        role: true
      }
    });

    if (!user) {
      return res.status(401).json({
        error: 'Invalid email or password',
        code: 'INVALID_CREDENTIALS'
      });
    }

    // Check if account is active
    if (!user.isActive) {
      return res.status(401).json({
        error: 'Account is deactivated',
        code: 'ACCOUNT_DEACTIVATED'
      });
    }

    // Check if account is locked
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(423).json({
        error: 'Account is temporarily locked due to failed login attempts',
        code: 'ACCOUNT_LOCKED',
        lockedUntil: user.lockedUntil
      });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password);

    if (!isValidPassword) {
      // Handle failed login attempt
      await handleFailedLogin(user.id);
      
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'LOGIN_FAILED',
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
          metadata: {
            reason: 'invalid_password',
            failedAttempts: (user.failedLoginAttempts || 0) + 1
          }
        }
      });

      return res.status(401).json({
        error: 'Invalid email or password',
        code: 'INVALID_CREDENTIALS'
      });
    }

    // Reset failed login attempts on successful login
    await resetFailedLoginAttempts(user.id);

    // Generate JWT token
    const token = jwt.sign(
      { 
        userId: user.id,
        email: user.email,
        role: user.role
      },
      process.env.JWT_SECRET!,
      { 
        expiresIn: process.env.JWT_EXPIRES_IN || '24h',
        issuer: 'supersplax-mail-server',
        audience: 'supersplax-mail-client'
      }
    );

    // Create session record
    const session = await prisma.userSession.create({
      data: {
        userId: user.id,
        token: crypto.randomBytes(32).toString('hex'),
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 hours
      }
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'LOGIN_SUCCESS',
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        metadata: {
          sessionId: session.id
        }
      }
    });

    // Publish login event
    await kafkaService.publishUserEvent({
      type: 'user_login',
      userId: user.id,
      timestamp: new Date().toISOString(),
      metadata: {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      }
    });

    logger.info('User logged in successfully', {
      userId: user.id,
      email: user.email,
      ip: req.ip,
      sessionId: session.id
    });

    const userResponse = {
      id: user.id,
      email: user.email,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      emailVerified: user.emailVerified,
      role: user.role
    };

    res.json({
      message: 'Login successful',
      token,
      user: userResponse
    });

  } catch (error) {
    logger.error('Login error:', error);
    res.status(500).json({
      error: 'Login failed',
      code: 'LOGIN_ERROR'
    });
  }
});

// Logout endpoint
router.post('/logout', authenticateToken, async (req, res) => {
  try {
    const user = (req as any).user;
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1];

    if (token) {
      // Invalidate session
      await prisma.userSession.updateMany({
        where: {
          userId: user.id,
          isActive: true
        },
        data: {
          isActive: false
        }
      });

      // Create audit log
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'LOGOUT',
          ipAddress: req.ip,
          userAgent: req.headers['user-agent']
        }
      });

      // Publish logout event
      await kafkaService.publishUserEvent({
        type: 'user_logout',
        userId: user.id,
        timestamp: new Date().toISOString(),
        metadata: {
          ipAddress: req.ip
        }
      });
    }

    logger.info('User logged out', {
      userId: user.id,
      ip: req.ip
    });

    res.json({ message: 'Logged out successfully' });

  } catch (error) {
    logger.error('Logout error:', error);
    res.status(500).json({
      error: 'Logout failed',
      code: 'LOGOUT_ERROR'
    });
  }
});

// Get current user profile
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const user = (req as any).user;

    const userProfile = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        username: true,
        firstName: true,
        lastName: true,
        avatar: true,
        signature: true,
        role: true,
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: true,
        createdAt: true,
        settings: true
      }
    });

    if (!userProfile) {
      return res.status(404).json({
        error: 'User not found',
        code: 'USER_NOT_FOUND'
      });
    }

    res.json({ user: userProfile });

  } catch (error) {
    logger.error('Get user profile error:', error);
    res.status(500).json({
      error: 'Failed to get user profile',
      code: 'PROFILE_ERROR'
    });
  }
});

export default router;
