const winston = require('winston');
const path = require('path');

// Log levels
const LOG_LEVELS = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  verbose: 4,
  debug: 5,
  silly: 6
};

// Colors for console output
const LOG_COLORS = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  verbose: 'grey',
  debug: 'white',
  silly: 'rainbow'
};

winston.addColors(LOG_COLORS);

class Logger {
  constructor(moduleName = 'APP') {
    this.moduleName = moduleName;
    this.logLevel = process.env.LOG_LEVEL || 'info';
    this.logDir = process.env.LOG_FILE_PATH || './logs';

    // Ensure logs directory exists
    const fs = require('fs');
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(path.dirname(this.logDir), { recursive: true });
    }

    this.logger = this.createLogger();
  }

  createLogger() {
    const logFormat = winston.format.combine(
      winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
      winston.format.errors({ stack: true }),
      winston.format.json()
    );

    const consoleFormat = winston.format.combine(
      winston.format.colorize({ all: true }),
      winston.format.timestamp({ format: 'HH:mm:ss' }),
      winston.format.printf(({ timestamp, level, message, module, ...meta }) => {
        const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
        return `${timestamp} [${level}] [${module || this.moduleName}]: ${message} ${metaStr}`;
      })
    );

    const transports = [];

    // Console transport (always enabled in development)
    if (process.env.NODE_ENV !== 'test') {
      transports.push(
        new winston.transports.Console({
          level: this.logLevel,
          format: consoleFormat
        })
      );
    }

    // File transports (only in production or when explicitly enabled)
    if (process.env.NODE_ENV === 'production' || process.env.ENABLE_FILE_LOGGING === 'true') {
      transports.push(
        // General log file
        new winston.transports.File({
          filename: path.join(this.logDir, 'app.log'),
          level: 'info',
          format: logFormat,
          maxsize: 10485760, // 10MB
          maxFiles: 5
        }),
        // Error log file
        new winston.transports.File({
          filename: path.join(this.logDir, 'error.log'),
          level: 'error',
          format: logFormat,
          maxsize: 10485760, // 10MB
          maxFiles: 5
        })
      );
    }

    return winston.createLogger({
      levels: LOG_LEVELS,
      level: this.logLevel,
      format: logFormat,
      defaultMeta: { module: this.moduleName },
      transports,
      exitOnError: false
    });
  }

  // Core logging methods
  error(message, meta = {}) {
    this.logger.error(message, meta);
    Logger.emit('error', message, meta, this.moduleName);
  }

  warn(message, meta = {}) {
    this.logger.warn(message, meta);
    Logger.emit('warn', message, meta, this.moduleName);
  }

  info(message, meta = {}) {
    this.logger.info(message, meta);
    Logger.emit('info', message, meta, this.moduleName);
  }

  http(message, meta = {}) {
    this.logger.http(message, meta);
    Logger.emit('http', message, meta, this.moduleName);
  }

  verbose(message, meta = {}) {
    this.logger.verbose(message, meta);
    Logger.emit('verbose', message, meta, this.moduleName);
  }

  debug(message, meta = {}) {
    this.logger.debug(message, meta);
    Logger.emit('debug', message, meta, this.moduleName);
  }

  silly(message, meta = {}) {
    this.logger.silly(message, meta);
    Logger.emit('silly', message, meta, this.moduleName);
  }

  // Convenience methods for common use cases
  apiRequest(req, res, responseTime) {
    this.http(`${req.method} ${req.url}`, {
      method: req.method,
      url: req.url,
      statusCode: res.statusCode,
      responseTime: `${responseTime}ms`,
      userAgent: req.get('User-Agent'),
      ip: req.ip
    });
  }

  dbOperation(operation, collection, duration, result = {}) {
    this.debug(`DB ${operation} on ${collection}`, {
      operation,
      collection,
      duration: `${duration}ms`,
      ...result
    });
  }

  scraperEvent(event, details = {}) {
    this.info(`Scraper: ${event}`, {
      event,
      timestamp: new Date().toISOString(),
      ...details
    });
  }

  scraperError(error, context = {}) {
    this.error(`Scraper Error: ${error.message}`, {
      error: error.stack,
      ...context
    });
  }

  analyticsEvent(event, data = {}) {
    this.info(`Analytics: ${event}`, {
      event,
      timestamp: new Date().toISOString(),
      ...data
    });
  }

  performance(operation, duration, details = {}) {
    const logLevel = duration > 1000 ? 'warn' : 'debug';
    this[logLevel](`Performance: ${operation} took ${duration}ms`, {
      operation,
      duration,
      threshold: duration > 1000 ? 'SLOW' : 'OK',
      ...details
    });
  }

  // Conditional logging based on environment
  devOnly(level, message, meta = {}) {
    if (process.env.NODE_ENV === 'development') {
      this[level](message, meta);
    }
  }

  prodOnly(level, message, meta = {}) {
    if (process.env.NODE_ENV === 'production') {
      this[level](message, meta);
    }
  }

  // Create child logger with additional context
  child(additionalMeta = {}) {
    const childLogger = Object.create(this);
    childLogger.logger = this.logger.child(additionalMeta);
    return childLogger;
  }
}

// Static listener management for log streaming (e.g., WebSocket dashboard)
Logger.listeners = new Set();

Logger.addListener = function addListener(listener) {
  if (typeof listener === 'function') {
    Logger.listeners.add(listener);
  }
};

Logger.removeListener = function removeListener(listener) {
  Logger.listeners.delete(listener);
};

Logger.emit = function emit(level, message, meta = {}, moduleName = 'APP') {
  if (!Logger.listeners.size) {
    return;
  }

  const payload = {
    level,
    message,
    module: moduleName,
    timestamp: new Date().toISOString(),
    meta
  };

  for (const listener of Logger.listeners) {
    try {
      listener(payload);
    } catch (error) {
      // Ignore listener errors to avoid breaking logging pipeline
    }
  }
};

// Factory function to create loggers for different modules
function createLogger(moduleName) {
  return new Logger(moduleName);
}

// Export singleton for backwards compatibility
const defaultLogger = new Logger();

module.exports = {
  Logger,
  createLogger,
  logger: defaultLogger,
  addListener: Logger.addListener,
  removeListener: Logger.removeListener,
  // Export for direct usage
  error: defaultLogger.error.bind(defaultLogger),
  warn: defaultLogger.warn.bind(defaultLogger),
  info: defaultLogger.info.bind(defaultLogger),
  debug: defaultLogger.debug.bind(defaultLogger),
  http: defaultLogger.http.bind(defaultLogger)
};
