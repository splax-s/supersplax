import express from 'express';
import cors from 'cors';
import helm// Health check endpoint
app.get('/health', async (req, res) => {
  const elasticsearchHealth = await elasticsearchService.getStats();
  
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    services: {
      database: 'Connected',
      kafka: kafkaService.connected ? 'Connected' : 'Disconnected',
      elasticsearch: elasticsearchHealth.status || 'Unknown',
    },
  });
});lmet';
import compression from 'compression';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import path from 'path';

// Load environment variables
dotenv.config();

// Routes
import authRoutes from './routes/auth';
import emailRoutes from './routes/emails';
import folderRoutes from './routes/folders';
import labelRoutes from './routes/labels';
import contactRoutes from './routes/contacts';
import settingsRoutes from './routes/settings';
import searchRoutes from './routes/search';
import uploadRoutes from './routes/upload';
import adminRoutes from './routes/admin';

// Middleware
import { authenticateToken } from '../middleware/auth';
import { errorHandler } from '../middleware/errorHandler';
import { rateLimiter } from '../middleware/rateLimiter';

// Services
import { setupSocketIO } from './services/socketService';
import { kafkaService } from '../services/kafkaService';
import { elasticsearchService } from '../services/elasticsearchService';
import { logger } from '../utils/logger';

const app = express();
const server = createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
  },
});

// Initialize Prisma
export const prisma = new PrismaClient();

// Middleware
app.use(helmet());
app.use(compression());
app.use(morgan('combined'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// CORS configuration
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));

// Rate limiting
app.use(rateLimiter);

// Serve uploaded files
app.use('/uploads', express.static(path.join(__dirname, '../../uploads')));

// Health check
app.get('/health', async (req, res) => {
  const elasticsearchHealth = await elasticsearchService.getStats();
  
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    services: {
      database: 'Connected',
      kafka: kafkaService.connected ? 'Connected' : 'Disconnected',
      elasticsearch: elasticsearchHealth.status || 'Unknown',
    },
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/emails', authenticateToken, emailRoutes);
app.use('/api/folders', authenticateToken, folderRoutes);
app.use('/api/labels', authenticateToken, labelRoutes);
app.use('/api/contacts', authenticateToken, contactRoutes);
app.use('/api/settings', authenticateToken, settingsRoutes);
app.use('/api/search', authenticateToken, searchRoutes);
app.use('/api/upload', authenticateToken, uploadRoutes);
app.use('/api/admin', adminRoutes);

// Setup Socket.IO
setupSocketIO(io);

// Error handling
app.use(errorHandler);

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

const PORT = process.env.API_PORT || 3001;
const HOST = process.env.API_HOST || 'localhost';

server.listen(PORT, HOST, async () => {
  logger.info(`API server running on http://${HOST}:${PORT}`);
  
  // Initialize Kafka service
  try {
    await kafkaService.connect();
    logger.info('Kafka service initialized successfully');
  } catch (error) {
    logger.error('Failed to initialize Kafka service:', error);
  }

  // Initialize Elasticsearch service
  try {
    await elasticsearchService.connect();
    logger.info('Elasticsearch service initialized successfully');
  } catch (error) {
    logger.error('Failed to initialize Elasticsearch service:', error);
  }
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('Received SIGTERM, shutting down gracefully');
  await kafkaService.disconnect();
  await elasticsearchService.disconnect();
  await prisma.$disconnect();
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', async () => {
  logger.info('Received SIGINT, shutting down gracefully');
  await kafkaService.disconnect();
  await elasticsearchService.disconnect();
  await prisma.$disconnect();
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

export { io };
