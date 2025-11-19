const mongoose = require('mongoose');
const { SCRAPING_STATUS } = require('../../../shared/types');

const generateSessionId = () => {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `session_${timestamp}_${random}`;
};

const ScrapingSessionSchema = new mongoose.Schema({
  // Session identification
  sessionId: {
    type: String,
    required: true,
    unique: true,
    index: true,
    default: generateSessionId
  },

  // Source and target information
  source: {
    type: String,
    required: true,
    index: true,
    trim: true
  },

  targetUrl: {
    type: String,
    required: true,
    trim: true
  },

  targets: {
    type: [String],
    default: []
  },

  jobId: {
    type: String,
    index: true
  },

  triggeredBy: {
    type: String,
    default: 'manual'
  },

  targetType: {
    type: String,
    enum: ['list', 'detail', 'list_with_details'],
    default: 'list'
  },

  // Session timing
  startedAt: {
    type: Date,
    required: false, // Not required for queued sessions
    index: true
  },

  completedAt: {
    type: Date,
    index: true
  },

  duration: {
    type: Number, // in milliseconds
    min: 0
  },

  // Session status and progress
  status: {
    type: String,
    enum: Object.values(SCRAPING_STATUS),
    default: SCRAPING_STATUS.RUNNING,
    required: true,
    index: true
  },

  progress: {
    current: {
      type: Number,
      default: 0,
      min: 0
    },
    total: {
      type: Number,
      default: 0,
      min: 0
    },
    percentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    }
  },

  // Results and statistics
  results: {
    propertiesFound: {
      type: Number,
      default: 0,
      min: 0
    },
    propertiesProcessed: {
      type: Number,
      default: 0,
      min: 0
    },
    propertiesSkipped: {
      type: Number,
      default: 0,
      min: 0
    },
    newProperties: {
      type: Number,
      default: 0,
      min: 0
    },
    updatedProperties: {
      type: Number,
      default: 0,
      min: 0
    },
    errors: {
      type: Number,
      default: 0,
      min: 0
    }
  },

  // Configuration used for this session
  configuration: {
    maxPages: Number,
    delayMin: Number,
    delayMax: Number,
    timeout: Number,
    concurrentLimit: Number,
    retryLimit: Number,
    selectors: {
      type: mongoose.Schema.Types.Mixed
    },
    filters: {
      type: mongoose.Schema.Types.Mixed
    },
    headers: {
      type: mongoose.Schema.Types.Mixed
    },
    parserType: String,
    propertyType: String
  },

  // Error tracking
  errorLog: [{
    timestamp: {
      type: Date,
      default: Date.now
    },
    type: {
      type: String,
      enum: ['navigation', 'parsing', 'validation', 'database', 'network', 'timeout', 'other']
    },
    message: String,
    details: mongoose.Schema.Types.Mixed,
    url: String,
    resolved: {
      type: Boolean,
      default: false
    }
  }],

  // Performance metrics
  performance: {
    avgPageLoadTime: Number,
    avgProcessingTime: Number,
    memoryUsage: {
      peak: Number,
      average: Number
    },
    networkRequests: {
      total: Number,
      failed: Number,
      avgResponseTime: Number
    }
  },

  // Logs and debugging
  logs: [{
    timestamp: {
      type: Date,
      default: Date.now
    },
    level: {
      type: String,
      enum: ['debug', 'info', 'warn', 'error']
    },
    message: String,
    metadata: mongoose.Schema.Types.Mixed
  }],

  // Screenshots and artifacts (optional)
  artifacts: [{
    type: {
      type: String,
      enum: ['screenshot', 'html_dump', 'network_log', 'console_log']
    },
    filename: String,
    path: String,
    size: Number,
    createdAt: {
      type: Date,
      default: Date.now
    }
  }],

  // Scheduling information
  scheduling: {
    isScheduled: {
      type: Boolean,
      default: false
    },
    scheduledBy: String, // cron, manual, api
    nextRun: Date,
    cronExpression: String
  }

}, {
  timestamps: true,
  collection: 'scraping_sessions'
});

// Indexes for performance
ScrapingSessionSchema.index({ startedAt: -1 });
ScrapingSessionSchema.index({ source: 1, startedAt: -1 });
ScrapingSessionSchema.index({ status: 1, startedAt: -1 });
ScrapingSessionSchema.index({ jobId: 1, startedAt: -1 });
ScrapingSessionSchema.index({ 'scheduling.nextRun': 1 });

// Virtual for session duration in human-readable format
ScrapingSessionSchema.virtual('durationFormatted').get(function() {
  if (!this.duration) return null;

  const seconds = Math.floor(this.duration / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  } else {
    return `${seconds}s`;
  }
});

// Virtual for success rate
ScrapingSessionSchema.virtual('successRate').get(function() {
  const total = this.results.propertiesFound;
  const processed = this.results.propertiesProcessed;

  if (total === 0) return 0;
  return Math.round((processed / total) * 100);
});

// Instance methods
ScrapingSessionSchema.methods.updateProgress = function(current, total) {
  this.progress.current = current;
  this.progress.total = total;
  this.progress.percentage = total > 0 ? Math.round((current / total) * 100) : 0;
};

ScrapingSessionSchema.methods.addError = function(type, message, details = {}, url = null) {
  this.errorLog.push({
    type,
    message,
    details,
    url,
    timestamp: new Date()
  });
  this.results.errors = this.errorLog.length;
};

ScrapingSessionSchema.methods.addLog = function(level, message, metadata = {}) {
  this.logs.push({
    level,
    message,
    metadata,
    timestamp: new Date()
  });
};

ScrapingSessionSchema.methods.complete = function(status = SCRAPING_STATUS.COMPLETED) {
  this.status = status;
  this.completedAt = new Date();
  this.duration = this.completedAt - this.startedAt;
  this.progress.percentage = 100;
};

ScrapingSessionSchema.methods.updatePerformanceMetrics = function(metrics) {
  Object.assign(this.performance, metrics);
};

ScrapingSessionSchema.methods.addArtifact = function(type, filename, path, size) {
  this.artifacts.push({
    type,
    filename,
    path,
    size,
    createdAt: new Date()
  });
};

// Static methods
ScrapingSessionSchema.statics.getActiveSessions = function() {
  return this.find({
    status: SCRAPING_STATUS.RUNNING
  }).sort({ startedAt: -1 });
};

ScrapingSessionSchema.statics.getRecentSessions = function(limit = 10, source = null) {
  const query = source ? { source } : {};
  return this.find(query)
    .sort({ startedAt: -1 })
    .limit(limit);
};

ScrapingSessionSchema.statics.getSessionStats = function(timeframe = 'day') {
  const now = new Date();
  let startDate;

  switch (timeframe) {
    case 'hour':
      startDate = new Date(now.getTime() - 60 * 60 * 1000);
      break;
    case 'day':
      startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      break;
    case 'week':
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    case 'month':
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      break;
    default:
      startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  }

  return this.aggregate([
    {
      $match: {
        startedAt: { $gte: startDate }
      }
    },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        totalProperties: { $sum: '$results.propertiesProcessed' },
        totalErrors: { $sum: '$results.errors' },
        avgDuration: { $avg: '$duration' }
      }
    }
  ]);
};

// Pre-save middleware
ScrapingSessionSchema.pre('save', function(next) {
  // Update progress percentage
  if (this.progress.total > 0) {
    this.progress.percentage = Math.round((this.progress.current / this.progress.total) * 100);
  }

  next();
});

module.exports = mongoose.model('ScrapingSession', ScrapingSessionSchema);
