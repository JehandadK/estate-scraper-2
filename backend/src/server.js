const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
require('dotenv').config();

const { connect: connectDatabase } = require('./config/database');
const logger = require('./utils/logger');
const apiRoutes = require('./routes');
const { errorHandler, notFound } = require('./middleware/errorMiddleware');
const { initializeScraperService, shutdownScraperService } = require('./services/scraper');
const { jobManager } = require('./services/jobManager');
const { initializeWebSocketServer, shutdownWebSocketServer } = require('./services/websocket');

const app = express();
const PORT = process.env.PORT || 5002;
let httpServer;
let isShuttingDown = false;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com"],
      scriptSrcAttr: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com"],
      fontSrc: ["'self'", "data:", "https://cdnjs.cloudflare.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "ws:", "wss:"]
    }
  }
}));

// CORS configuration
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true
}));

// Logging middleware
app.use(morgan('combined', {
  stream: {
    write: (message) => logger.info(message.trim())
  }
}));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// Dashboard route (serve before API routes to avoid conflicts)
app.use('/dashboard', require('./routes/dashboardRoutes'));

// API routes
app.use('/api', apiRoutes);

// Error handling middleware
app.use(notFound);
app.use(errorHandler);

// Graceful shutdown handling
async function closeHttpServer() {
  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
    httpServer = null;
  }
}

async function gracefulShutdown(reason, error) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  if (reason) {
    logger.info(`Graceful shutdown initiated: ${reason}`);
  }

  if (error) {
    logger.error('Shutdown triggered by error', error);
  }

  try {
    await shutdownScraperService();
  } catch (scraperError) {
    logger.warn('Error shutting down scraper service', { error: scraperError.message });
  }

  try {
    shutdownWebSocketServer();
  } catch (wsError) {
    logger.warn('Error shutting down WebSocket server', { error: wsError.message });
  }

  try {
    await closeHttpServer();
  } catch (serverError) {
    logger.warn('Error closing HTTP server', { error: serverError.message });
  }
}

process.on('SIGTERM', async () => {
  await gracefulShutdown('SIGTERM received');
  process.exit(0);
});

process.on('SIGINT', async () => {
  await gracefulShutdown('SIGINT received');
  process.exit(0);
});

// Start server
async function startServer() {
  try {
    // Connect to database
    await connectDatabase();

    // Initialize job manager
    try {
      await jobManager.initialize();
      logger.info('✅ Job manager initialized');
    } catch (error) {
      logger.warn('⚠️ Job manager initialization failed', error.message);
    }

    // Initialize scraper service
    try {
      await initializeScraperService();
      logger.info('✅ Scraper service initialized');
    } catch (error) {
      logger.warn('⚠️ Scraper service initialization failed, continuing without scraper', error.message);
    }

    // Start HTTP server with WebSocket support
    httpServer = http.createServer(app);
    initializeWebSocketServer(httpServer);

    httpServer.listen(PORT, () => {
      logger.info(`🚀 Server running on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
      logger.info(`📊 Health check available at http://localhost:${PORT}/health`);
      logger.info(`🔗 API available at http://localhost:${PORT}/api`);
      logger.info(`📈 Dashboard available at http://localhost:${PORT}/dashboard`);
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    await gracefulShutdown('startup failure', error);
    process.exit(1);
  }
}

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  gracefulShutdown('uncaught exception', error).finally(() => {
    process.exit(1);
  });
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
  gracefulShutdown('unhandled rejection').finally(() => {
    process.exit(1);
  });
});

startServer();

module.exports = app;
