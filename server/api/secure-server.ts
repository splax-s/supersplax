import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { PrismaClient } from '@prisma/client';
import { logger } from '../utils/logger';
import { errorHandler } from '../middleware/errorHandler';

// Secure route imports
import authSecureRoutes from './routes/auth-secure';
import emailsSecureRoutes from './routes/emails-secure';
import foldersSecureRoutes from './routes/folders-secure';

// Legacy route imports (for backward compatibility)
import authRoutes from './routes/auth';
import emailsRoutes from './routes/emails';
import foldersRoutes from './routes/folders';
import labelsRoutes from './routes/labels';
import contactsRoutes from './routes/contacts';
import searchRoutes from './routes/search';
import settingsRoutes from './routes/settings';
import uploadRoutes from './routes/upload';

const app = express();
const PORT = process.env.PORT || 3001;
const prisma = new PrismaClient();

// Trust proxy for accurate IP addresses
app.set('trust proxy', 1);

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false
}));

// CORS configuration
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? process.env.FRONTEND_URL 
    : ['http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['X-Total-Count', 'X-Page-Count']
}));

// Global rate limiting
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // Limit each IP to 1000 requests per windowMs
  message: {
    error: 'Too many requests from this IP, please try again later',
    code: 'RATE_LIMIT_EXCEEDED'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // Skip rate limiting for health checks
    return req.path === '/health' || req.path === '/api/health';
  }
});

app.use(globalLimiter);

// Body parsing middleware
app.use(express.json({ 
  limit: '10mb',
  verify: (req, res, buf) => {
    try {
      JSON.parse(buf.toString());
    } catch (e) {
      const error = new Error('Invalid JSON') as any;
      error.status = 400;
      throw error;
    }
  }
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging middleware
app.use((req, res, next) => {
  const startTime = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    logger.info('HTTP Request', {
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      duration,
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });
  });
  
  next();
});

// Health check endpoint
app.get('/health', async (req, res) => {
  try {
    // Check database connection
    await prisma.$queryRaw`SELECT 1`;
    
    res.status(200).json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        database: 'connected',
        api: 'running'
      },
      version: process.env.npm_package_version || '1.0.0'
    });
  } catch (error) {
    logger.error('Health check failed:', error);
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      services: {
        database: 'disconnected',
        api: 'running'
      },
      error: 'Database connection failed'
    });
  }
});

// API routes with versioning
app.use('/api/v1/auth', authSecureRoutes);
app.use('/api/v1/emails', emailsSecureRoutes);
app.use('/api/v1/folders', foldersSecureRoutes);

// Legacy API routes (v0) for backward compatibility
app.use('/api/auth', authRoutes);
app.use('/api/emails', emailsRoutes);
app.use('/api/folders', foldersRoutes);
app.use('/api/labels', labelsRoutes);
app.use('/api/contacts', contactsRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/upload', uploadRoutes);

// API documentation endpoint
app.get('/api/docs', (req, res) => {
  res.json({
    name: 'SuperSplax Mail Server API',
    version: '1.0.0',
    description: 'Secure mail server API with comprehensive security features',
    endpoints: {
      v1: {
        auth: '/api/v1/auth',
        emails: '/api/v1/emails',
        folders: '/api/v1/folders'
      },
      legacy: {
        auth: '/api/auth',
        emails: '/api/emails',
        folders: '/api/folders',
        labels: '/api/labels',
        contacts: '/api/contacts',
        search: '/api/search',
        settings: '/api/settings',
        upload: '/api/upload'
      }
    },
    security: {
      authentication: 'JWT Bearer Token',
      rateLimiting: 'Multiple tiers with progressive limits',
      encryption: 'AES-256 for sensitive data',
      auditLogging: 'Comprehensive audit trail',
      inputSanitization: 'All inputs sanitized and validated'
    }
  });
});

// API status endpoint
app.get('/api/status', async (req, res) => {
  try {
    const [userCount, emailCount] = await Promise.all([
      prisma.user.count(),
      prisma.email.count()
    ]);

    res.json({
      status: 'operational',
      timestamp: new Date().toISOString(),
      statistics: {
        totalUsers: userCount,
        totalEmails: emailCount
      },
      uptime: process.uptime(),
      memoryUsage: process.memoryUsage()
    });
  } catch (error) {
    logger.error('Status check failed:', error);
    res.status(500).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      error: 'Failed to retrieve status'
    });
  }
});

// Catch-all for undefined routes
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Endpoint not found',
    code: 'ENDPOINT_NOT_FOUND',
    path: req.originalUrl,
    method: req.method,
    availableEndpoints: [
      '/health',
      '/api/docs',
      '/api/status',
      '/api/v1/*',
      '/api/*'
    ]
  });
});

// Global error handler (must be last)
app.use(errorHandler);

// Graceful shutdown handling
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully...');
  
  try {
    await prisma.$disconnect();
    logger.info('Database connections closed');
    process.exit(0);
  } catch (error) {
    logger.error('Error during shutdown:', error);
    process.exit(1);
  }
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, shutting down gracefully...');
  
  try {
    await prisma.$disconnect();
    logger.info('Database connections closed');
    process.exit(0);
  } catch (error) {
    logger.error('Error during shutdown:', error);
    process.exit(1);
  }
});

// Unhandled promise rejection handler
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Promise Rejection:', { reason, promise });
});

// Uncaught exception handler
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});

// Start server
const server = app.listen(PORT, () => {
  logger.info(`🚀 SuperSplax Mail Server running on port ${PORT}`, {
    port: PORT,
    nodeEnv: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString()
  });
});

// Handle server errors
server.on('error', (error: any) => {
  if (error.code === 'EADDRINUSE') {
    logger.error(`Port ${PORT} is already in use`);
    process.exit(1);
  } else {
    logger.error('Server error:', error);
  }
});

export default app;
