const mongoose = require('mongoose');
const { createLogger } = require('../utils/logger');

const logger = createLogger('DATABASE');

class DatabaseConnection {
  constructor() {
    this.isConnected = false;
    this.connectionAttempts = 0;
    this.maxRetries = 5;
    this.retryDelay = 5000; // 5 seconds
  }

  async connect() {
    const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/estate_scraper';

    logger.info('Attempting to connect to MongoDB...', { uri: uri.replace(/\/\/.*@/, '//***:***@') });

    const options = {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      bufferCommands: false
    };

    try {
      await mongoose.connect(uri, options);
      this.isConnected = true;
      this.connectionAttempts = 0;

      logger.info('Successfully connected to MongoDB', {
        host: mongoose.connection.host,
        port: mongoose.connection.port,
        database: mongoose.connection.name
      });

      this.setupEventHandlers();
      return true;
    } catch (error) {
      this.connectionAttempts++;
      logger.error('Failed to connect to MongoDB', {
        error: error.message,
        attempt: this.connectionAttempts,
        maxRetries: this.maxRetries
      });

      if (this.connectionAttempts < this.maxRetries) {
        logger.info(`Retrying connection in ${this.retryDelay}ms...`);
        await this.delay(this.retryDelay);
        return this.connect();
      } else {
        logger.error('Max connection attempts reached. Exiting...');
        process.exit(1);
      }
    }
  }

  setupEventHandlers() {
    mongoose.connection.on('connected', () => {
      this.isConnected = true;
      logger.info('MongoDB connection established');
    });

    mongoose.connection.on('error', (error) => {
      this.isConnected = false;
      logger.error('MongoDB connection error', { error: error.message });
    });

    mongoose.connection.on('disconnected', () => {
      this.isConnected = false;
      logger.warn('MongoDB connection lost');
    });

    mongoose.connection.on('reconnected', () => {
      this.isConnected = true;
      logger.info('MongoDB reconnected');
    });

    // Graceful shutdown
    process.on('SIGINT', async () => {
      logger.info('Received SIGINT. Gracefully closing MongoDB connection...');
      await this.disconnect();
      process.exit(0);
    });

    process.on('SIGTERM', async () => {
      logger.info('Received SIGTERM. Gracefully closing MongoDB connection...');
      await this.disconnect();
      process.exit(0);
    });
  }

  async disconnect() {
    if (this.isConnected) {
      try {
        await mongoose.connection.close();
        this.isConnected = false;
        logger.info('MongoDB connection closed gracefully');
      } catch (error) {
        logger.error('Error closing MongoDB connection', { error: error.message });
      }
    }
  }

  async healthCheck() {
    try {
      await mongoose.connection.db.admin().ping();
      return {
        status: 'healthy',
        connected: this.isConnected,
        readyState: mongoose.connection.readyState,
        host: mongoose.connection.host,
        port: mongoose.connection.port,
        database: mongoose.connection.name
      };
    } catch (error) {
      logger.error('Database health check failed', { error: error.message });
      return {
        status: 'unhealthy',
        connected: false,
        error: error.message
      };
    }
  }

  getStats() {
    const connection = mongoose.connection;
    return {
      readyState: this.getReadyStateText(connection.readyState),
      host: connection.host,
      port: connection.port,
      name: connection.name,
      collections: Object.keys(connection.collections),
      models: mongoose.modelNames()
    };
  }

  getReadyStateText(state) {
    const states = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting'
    };
    return states[state] || 'unknown';
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Performance monitoring
  enableSlowQueryLogging(threshold = 100) {
    mongoose.set('debug', (collectionName, method, query, doc, options) => {
      const startTime = Date.now();

      // Log slow queries
      setTimeout(() => {
        const duration = Date.now() - startTime;
        if (duration > threshold) {
          logger.warn('Slow MongoDB query detected', {
            collection: collectionName,
            method,
            query: JSON.stringify(query),
            duration: `${duration}ms`,
            threshold: `${threshold}ms`
          });
        }
      }, 0);
    });
  }
}

// Export singleton instance
const dbConnection = new DatabaseConnection();

module.exports = {
  DatabaseConnection,
  dbConnection,
  connect: () => dbConnection.connect(),
  disconnect: () => dbConnection.disconnect(),
  healthCheck: () => dbConnection.healthCheck(),
  getStats: () => dbConnection.getStats(),
  isConnected: () => dbConnection.isConnected
};