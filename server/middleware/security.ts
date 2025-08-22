import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { logger } from '../utils/logger';
import { securityMonitoringService } from '../services/securityMonitoringService';

const prisma = new PrismaClient();

// Rate limiting configurations
export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests from this IP, please try again later.',
    retryAfter: 15 * 60 * 1000
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 auth requests per windowMs
  message: {
    error: 'Too many authentication attempts, please try again later.',
    retryAfter: 15 * 60 * 1000
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Don't count successful requests
});

export const emailLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // Limit each IP to 10 email sends per minute
  message: {
    error: 'Too many emails sent, please wait before sending more.',
    retryAfter: 60 * 1000
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Enhanced helmet configuration
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'", "ws:", "wss:"],
      frameSrc: ["'none'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      manifestSrc: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false, // Disable for development
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  }
});

// JWT token validation middleware
export const authenticateToken = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      // Log unauthorized access attempt
      await securityMonitoringService.logSecurityEvent({
        type: 'unauthorized_access',
        ipAddress: req.ip || 'unknown',
        userAgent: req.headers['user-agent'],
        resource: req.path,
        severity: 'medium',
        timestamp: new Date(),
        metadata: {
          reason: 'Missing token',
          endpoint: req.path,
          method: req.method
        }
      });

      return res.status(401).json({ 
        error: 'Access token required',
        code: 'MISSING_TOKEN'
      });
    }

    // Verify JWT token
    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as any;
    
    // Check if user still exists and is active
    const user = await prisma.user.findUnique({
      where: { id: decoded.id }, // Use 'id' instead of 'userId'
      select: {
        id: true,
        email: true,
        username: true,
        firstName: true,
        lastName: true,
        isActive: true,
        isLocked: true,
        lastLoginAt: true,
        failedLoginAttempts: true,
        lockedUntil: true
      }
    });

    if (!user) {
      // Log attempt to use invalid user token
      await securityMonitoringService.logSecurityEvent({
        type: 'unauthorized_access',
        userId: decoded.id, // Use 'id' instead of 'userId'
        ipAddress: req.ip || 'unknown',
        userAgent: req.headers['user-agent'],
        resource: req.path,
        severity: 'high',
        timestamp: new Date(),
        metadata: {
          reason: 'User not found for token',
          endpoint: req.path,
          method: req.method
        }
      });

      return res.status(401).json({ 
        error: 'User not found',
        code: 'USER_NOT_FOUND'
      });
    }

    if (!user.isActive) {
      // Log attempt to use deactivated account
      await securityMonitoringService.logSecurityEvent({
        type: 'unauthorized_access',
        userId: user.id,
        ipAddress: req.ip || 'unknown',
        userAgent: req.headers['user-agent'],
        resource: req.path,
        severity: 'medium',
        timestamp: new Date(),
        metadata: {
          reason: 'Account deactivated',
          endpoint: req.path,
          method: req.method
        }
      });

      return res.status(401).json({ 
        error: 'Account is deactivated',
        code: 'ACCOUNT_DEACTIVATED'
      });
    }

    // Check if account is locked
    if (user.isLocked || (user.lockedUntil && user.lockedUntil > new Date())) {
      // Log attempt to use locked account
      await securityMonitoringService.logSecurityEvent({
        type: 'unauthorized_access',
        userId: user.id,
        ipAddress: req.ip || 'unknown',
        userAgent: req.headers['user-agent'],
        resource: req.path,
        severity: 'high',
        timestamp: new Date(),
        metadata: {
          reason: 'Account locked',
          endpoint: req.path,
          method: req.method,
          lockedUntil: user.lockedUntil
        }
      });

      return res.status(423).json({ 
        error: 'Account is temporarily locked due to failed login attempts',
        code: 'ACCOUNT_LOCKED',
        lockedUntil: user.lockedUntil
      });
    }

    // Add user to request object
    (req as any).user = user;
    
    // Log successful authentication
    logger.info(`Authenticated user: ${user.email}`, {
      userId: user.id,
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });

    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({ 
        error: 'Invalid token',
        code: 'INVALID_TOKEN'
      });
    }
    
    if (error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ 
        error: 'Token expired',
        code: 'TOKEN_EXPIRED'
      });
    }

    logger.error('Authentication error:', error);
    return res.status(500).json({ 
      error: 'Authentication failed',
      code: 'AUTH_ERROR'
    });
  }
};

// Admin role middleware
export const requireAdmin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = (req as any).user;
    
    // Check if user has admin role
    const adminUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { role: true }
    });

    if (!adminUser || adminUser.role !== 'ADMIN') {
      return res.status(403).json({ 
        error: 'Admin access required',
        code: 'INSUFFICIENT_PERMISSIONS'
      });
    }

    next();
  } catch (error) {
    logger.error('Admin check error:', error);
    return res.status(500).json({ 
      error: 'Permission check failed',
      code: 'PERMISSION_ERROR'
    });
  }
};

// Role-based access control middleware
export const requireRole = (requiredRoles: string | string[]) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = (req as any).user;
      
      if (!user) {
        return res.status(401).json({ 
          error: 'Authentication required',
          code: 'NOT_AUTHENTICATED'
        });
      }

      // Get user role
      const userWithRole = await prisma.user.findUnique({
        where: { id: user.id },
        select: { role: true }
      });

      if (!userWithRole) {
        return res.status(404).json({ 
          error: 'User not found',
          code: 'USER_NOT_FOUND'
        });
      }

      // Normalize required roles to array
      const roles = Array.isArray(requiredRoles) ? requiredRoles : [requiredRoles];
      
      // Check if user has any of the required roles
      if (!roles.includes(userWithRole.role)) {
        return res.status(403).json({ 
          error: `Access denied. Required role: ${roles.join(' or ')}`,
          code: 'INSUFFICIENT_PERMISSIONS',
          userRole: userWithRole.role,
          requiredRoles: roles
        });
      }

      next();
    } catch (error) {
      logger.error('Role check error:', error);
      return res.status(500).json({ 
        error: 'Permission check failed',
        code: 'PERMISSION_ERROR'
      });
    }
  };
};

// Email ownership validation
export const validateEmailOwnership = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { emailId } = req.params;
    const user = (req as any).user;

    if (!emailId) {
      return res.status(400).json({ 
        error: 'Email ID required',
        code: 'MISSING_EMAIL_ID'
      });
    }

    // Check if user owns this email or has access to it
    const email = await prisma.email.findFirst({
      where: {
        id: emailId,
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

    if (!email) {
      return res.status(404).json({ 
        error: 'Email not found or access denied',
        code: 'EMAIL_NOT_FOUND'
      });
    }

    (req as any).email = email;
    next();
  } catch (error) {
    logger.error('Email ownership validation error:', error);
    return res.status(500).json({ 
      error: 'Access validation failed',
      code: 'VALIDATION_ERROR'
    });
  }
};

// Input sanitization middleware
export const sanitizeInput = (req: Request, res: Response, next: NextFunction) => {
  const sanitizeString = (str: string): string => {
    if (typeof str !== 'string') return str;
    
    // Remove potential XSS vectors
    return str
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/on\w+\s*=/gi, '')
      .trim();
  };

  const sanitizeObject = (obj: any): any => {
    if (typeof obj === 'string') {
      return sanitizeString(obj);
    }
    
    if (Array.isArray(obj)) {
      return obj.map(sanitizeObject);
    }
    
    if (obj && typeof obj === 'object') {
      const sanitized: any = {};
      for (const [key, value] of Object.entries(obj)) {
        sanitized[key] = sanitizeObject(value);
      }
      return sanitized;
    }
    
    return obj;
  };

  // Sanitize request body
  if (req.body) {
    req.body = sanitizeObject(req.body);
  }

  // Sanitize query parameters
  if (req.query) {
    req.query = sanitizeObject(req.query);
  }

  next();
};

// Password strength validation
export const validatePassword = (password: string): { isValid: boolean; errors: string[] } => {
  const errors: string[] = [];
  
  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }
  
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }
  
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }
  
  if (!/\d/.test(password)) {
    errors.push('Password must contain at least one number');
  }
  
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
    errors.push('Password must contain at least one special character');
  }
  
  // Check for common passwords
  const commonPasswords = [
    'password', '12345678', 'qwerty', 'abc123', 'password123',
    'admin', 'letmein', 'welcome', 'monkey', '1234567890'
  ];
  
  if (commonPasswords.includes(password.toLowerCase())) {
    errors.push('Password is too common, please choose a stronger password');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

// Account lockout handling
export const handleFailedLogin = async (userId: string): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { failedLoginAttempts: true }
    });

    if (!user) return;

    const failedAttempts = (user.failedLoginAttempts || 0) + 1;
    const maxAttempts = 5;
    
    let updateData: any = {
      failedLoginAttempts: failedAttempts
    };

    // Lock account after max attempts
    if (failedAttempts >= maxAttempts) {
      const lockDuration = 30 * 60 * 1000; // 30 minutes
      updateData.lockedUntil = new Date(Date.now() + lockDuration);
      
      logger.warn(`Account locked due to failed login attempts`, {
        userId,
        failedAttempts,
        lockedUntil: updateData.lockedUntil
      });
    }

    await prisma.user.update({
      where: { id: userId },
      data: updateData
    });
  } catch (error) {
    logger.error('Failed login handling error:', error);
  }
};

// Reset failed login attempts on successful login
export const resetFailedLoginAttempts = async (userId: string): Promise<void> => {
  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date()
      }
    });
  } catch (error) {
    logger.error('Reset failed login attempts error:', error);
  }
};

// Session management
export const generateSecureToken = (): string => {
  const crypto = require('crypto');
  return crypto.randomBytes(32).toString('hex');
};

// IP whitelist middleware (for admin endpoints)
export const ipWhitelist = (allowedIPs: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const clientIP = req.ip || req.connection.remoteAddress || req.socket.remoteAddress;
    
    if (process.env.NODE_ENV === 'development') {
      // Allow all IPs in development
      return next();
    }
    
    if (!allowedIPs.includes(clientIP)) {
      logger.warn(`Blocked request from unauthorized IP: ${clientIP}`);
      return res.status(403).json({ 
        error: 'Access denied from this IP address',
        code: 'IP_BLOCKED'
      });
    }
    
    next();
  };
};

// Content type validation
export const validateContentType = (allowedTypes: string[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const contentType = req.headers['content-type'];
    
    if (!contentType || !allowedTypes.some(type => contentType.includes(type))) {
      return res.status(415).json({ 
        error: 'Unsupported content type',
        code: 'INVALID_CONTENT_TYPE',
        allowedTypes
      });
    }
    
    next();
  };
};

export {
  prisma
};
