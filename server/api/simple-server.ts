import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { emailService } from '../services/emailService';
import { kafkaService } from '../services/kafkaService';
import { notificationService } from '../services/notificationService';
import { authenticateToken } from '../middleware/auth';

// Import auth routes
import authRoutes from './routes/auth';
import emailRoutes from './routes/emails';
import folderRoutes from './routes/folders';
import contactRoutes from './routes/contacts';
import labelRoutes from './routes/labels';
import settingsRoutes from './routes/settings';
import searchRoutes from './routes/search';
import uploadRoutes from './routes/upload';
import adminRoutes from './routes/admin';

// Import secure v1 routes
import authSecureRoutes from './routes/auth-secure';
import emailsSecureRoutes from './routes/emails-secure';
import foldersSecureRoutes from './routes/folders-secure';
import securityRoutes from './routes/security';

// Load environment variables
dotenv.config();

const app = express();
const server = createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
  },
});

// Middleware
app.use(helmet());
app.use(compression());
app.use(morgan('combined'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// CORS configuration - allow multiple origins for development
const allowedOrigins = [
  process.env.FRONTEND_URL || 'http://localhost:3000',
  'http://127.0.0.1:5500',
  'http://localhost:5500',
  'file://',
  null
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (origin.startsWith('file://')) return callback(null, true);
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    if (origin.match(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
}));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Basic API routes
app.get('/api/test', (req, res) => {
  res.json({ message: 'API server is working!' });
});

// Test Kafka connection
app.get('/api/test/kafka', async (req, res) => {
  try {
    if (kafkaService.connected) {
      await kafkaService.publishUserEvent({
        type: 'user_login',
        userId: 'test-user',
        timestamp: new Date().toISOString(),
        metadata: { test: true }
      });
      res.json({ 
        status: 'success', 
        message: 'Kafka is connected and test event published',
        kafka: 'lensesio/fast-data-dev'
      });
    } else {
      res.json({ 
        status: 'disconnected', 
        message: 'Kafka is not connected yet',
        kafka: 'lensesio/fast-data-dev'
      });
    }
  } catch (error) {
    res.status(500).json({ 
      status: 'error', 
      message: 'Failed to test Kafka',
      error: error.message 
    });
  }
});

// Mount routes
// Legacy API routes (v0)
app.use('/api/auth', authRoutes);
app.use('/api/emails', authenticateToken, emailRoutes);
app.use('/api/folders', authenticateToken, folderRoutes);
app.use('/api/contacts', authenticateToken, contactRoutes);
app.use('/api/labels', authenticateToken, labelRoutes);
app.use('/api/settings', authenticateToken, settingsRoutes);
app.use('/api/search', authenticateToken, searchRoutes);
app.use('/api/upload', authenticateToken, uploadRoutes);
app.use('/api/admin', adminRoutes);

// Secure API routes (v1)
app.use('/api/v1/auth', authSecureRoutes);
app.use('/api/v1/emails', emailsSecureRoutes);
app.use('/api/v1/folders', foldersSecureRoutes);
app.use('/api/v1/security', securityRoutes);

// Mail server status endpoint  
app.get('/api/mail/status', async (req, res) => {
  try {
    const status = await emailService.getServerStatus();
    res.json(status);
  } catch (error) {
    console.error('Failed to get mail status:', error);
    res.status(500).json({ error: 'Failed to get mail server status' });
  }
});

// Domain info
app.get('/api/domain/info', (req, res) => {
  res.json({
    domain: 'supersplax.com',
    mailServer: 'mail.supersplax.com',
    smtpPort: 587,
    imapPort: 993,
    status: 'active',
    features: ['SMTP/IMAP', 'Web Interface', 'Real-time Sync'],
    kafka: 'lensesio/fast-data-dev'
  });
});

// Setup Socket.IO with notification service
notificationService.initialize(io);

// Link notification service with Kafka service
kafkaService.setNotificationService(notificationService);

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handling
app.use((err: any, req: any, res: any, next: any) => {
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = parseInt(process.env.API_PORT || '3001');
const HOST = process.env.API_HOST || 'localhost';

// Initialize Kafka service (non-blocking)
kafkaService.connect().catch(console.error);

server.listen(PORT, HOST, () => {
  console.log(`🚀 API server running on http://${HOST}:${PORT}`);
  console.log(`📧 Mail server features active`);
  console.log(`🔗 Kafka service: ${kafkaService.connected ? 'Connected' : 'Connecting...'}`);
  console.log(`🗄️  Database: PostgreSQL on port 5433`);
  console.log(`📈 Kafka UI: http://localhost:8090`);
  console.log(`🎛️  Kafka Control Center: http://localhost:3030`);
  console.log(`🗄️  pgAdmin: http://localhost:8081`);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('Received SIGTERM, shutting down gracefully');
  await kafkaService.disconnect();
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', async () => {
  console.log('Received SIGINT, shutting down gracefully');
  await kafkaService.disconnect();
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

export { io };
