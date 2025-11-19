const mongoose = require('mongoose');
const { ANALYTICS_TYPES } = require('../../../shared/types');

const AnalyticsSchema = new mongoose.Schema({
  // Analytics identification
  type: {
    type: String,
    enum: Object.values(ANALYTICS_TYPES),
    required: true,
    index: true
  },

  title: {
    type: String,
    required: true,
    trim: true
  },

  description: {
    type: String,
    trim: true
  },

  // Time period and scope
  period: {
    start: {
      type: Date,
      required: true,
      index: true
    },
    end: {
      type: Date,
      required: true,
      index: true
    },
    granularity: {
      type: String,
      enum: ['hourly', 'daily', 'weekly', 'monthly', 'yearly'],
      default: 'daily'
    }
  },

  // Scope and filters
  scope: {
    sources: [String], // Which websites/sources
    locations: {
      cities: [String],
      states: [String],
      zipcodes: [String]
    },
    propertyTypes: [String],
    priceRange: {
      min: Number,
      max: Number
    }
  },

  // Analytics data
  data: {
    // Raw data points
    dataPoints: [{
      timestamp: Date,
      value: mongoose.Schema.Types.Mixed,
      metadata: mongoose.Schema.Types.Mixed
    }],

    // Aggregated metrics
    metrics: {
      count: Number,
      sum: Number,
      average: Number,
      min: Number,
      max: Number,
      median: Number,
      standardDeviation: Number
    },

    // Trend analysis
    trends: {
      direction: {
        type: String,
        enum: ['up', 'down', 'stable', 'volatile']
      },
      percentage: Number,
      confidence: Number,
      r2Score: Number // Coefficient of determination
    },

    // Comparative data
    comparisons: [{
      label: String,
      current: Number,
      previous: Number,
      change: Number,
      changePercent: Number
    }]
  },

  // Visualization configuration
  visualization: {
    chartType: {
      type: String,
      enum: ['line', 'bar', 'pie', 'scatter', 'heatmap', 'histogram']
    },
    config: mongoose.Schema.Types.Mixed // Chart-specific configuration
  },

  // Processing information
  processing: {
    generatedAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    generatedBy: {
      type: String,
      enum: ['system', 'user', 'scheduled'],
      default: 'system'
    },
    processingTime: Number, // in milliseconds
    dataSource: {
      collections: [String],
      queryFilters: mongoose.Schema.Types.Mixed,
      recordCount: Number
    }
  },

  // Caching and refresh
  cache: {
    isValid: {
      type: Boolean,
      default: true
    },
    expiresAt: {
      type: Date,
      index: true
    },
    refreshInterval: {
      type: Number,
      default: 3600000 // 1 hour in milliseconds
    },
    lastRefreshed: Date
  },

  // User interaction
  userdata: {
    isBookmarked: {
      type: Boolean,
      default: false
    },
    tags: [String],
    notes: String,
    sharedWith: [String], // User IDs or email addresses
    accessLevel: {
      type: String,
      enum: ['private', 'team', 'public'],
      default: 'private'
    }
  },

  // Quality and validation
  quality: {
    confidenceScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0
    },
    dataCompleteness: {
      type: Number,
      min: 0,
      max: 100,
      default: 0
    },
    validationErrors: [String],
    warnings: [String]
  }

}, {
  timestamps: true,
  collection: 'analytics'
});

// Indexes for performance
AnalyticsSchema.index({ type: 1, 'processing.generatedAt': -1 });
AnalyticsSchema.index({ 'period.start': 1, 'period.end': 1 });
AnalyticsSchema.index({ 'cache.expiresAt': 1 });
AnalyticsSchema.index({ 'scope.locations.cities': 1 });
AnalyticsSchema.index({ 'userdata.isBookmarked': 1 });

// Compound indexes
AnalyticsSchema.index({
  type: 1,
  'scope.locations.cities': 1,
  'processing.generatedAt': -1
});

// Virtual for cache status
AnalyticsSchema.virtual('isCacheValid').get(function() {
  if (!this.cache.expiresAt) return false;
  return this.cache.isValid && new Date() < this.cache.expiresAt;
});

// Virtual for age
AnalyticsSchema.virtual('age').get(function() {
  return Date.now() - this.processing.generatedAt.getTime();
});

// Instance methods
AnalyticsSchema.methods.addDataPoint = function(value, metadata = {}) {
  this.data.dataPoints.push({
    timestamp: new Date(),
    value,
    metadata
  });
};

AnalyticsSchema.methods.calculateMetrics = function() {
  const values = this.data.dataPoints
    .map(point => typeof point.value === 'number' ? point.value : null)
    .filter(value => value !== null);

  if (values.length === 0) return;

  // Basic statistics
  this.data.metrics.count = values.length;
  this.data.metrics.sum = values.reduce((a, b) => a + b, 0);
  this.data.metrics.average = this.data.metrics.sum / values.length;
  this.data.metrics.min = Math.min(...values);
  this.data.metrics.max = Math.max(...values);

  // Median
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  this.data.metrics.median = sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];

  // Standard deviation
  const variance = values.reduce((acc, val) => {
    return acc + Math.pow(val - this.data.metrics.average, 2);
  }, 0) / values.length;
  this.data.metrics.standardDeviation = Math.sqrt(variance);
};

AnalyticsSchema.methods.analyzeTrend = function() {
  const points = this.data.dataPoints
    .filter(point => typeof point.value === 'number')
    .sort((a, b) => a.timestamp - b.timestamp);

  if (points.length < 2) return;

  const n = points.length;
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;

  points.forEach((point, index) => {
    const x = index;
    const y = point.value;
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  });

  // Linear regression
  const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
  const intercept = (sumY - slope * sumX) / n;

  // Calculate R²
  const avgY = sumY / n;
  let ssRes = 0, ssTot = 0;

  points.forEach((point, index) => {
    const predicted = slope * index + intercept;
    ssRes += Math.pow(point.value - predicted, 2);
    ssTot += Math.pow(point.value - avgY, 2);
  });

  const r2 = 1 - (ssRes / ssTot);

  // Determine trend direction
  let direction = 'stable';
  const changePercent = Math.abs(slope / avgY) * 100;

  if (changePercent > 5) { // More than 5% change
    direction = slope > 0 ? 'up' : 'down';
  } else if (changePercent < 1) {
    direction = 'stable';
  } else {
    direction = 'volatile';
  }

  this.data.trends = {
    direction,
    percentage: changePercent,
    confidence: Math.min(r2 * 100, 100),
    r2Score: r2
  };
};

AnalyticsSchema.methods.refreshCache = function(ttlMinutes = 60) {
  this.cache.lastRefreshed = new Date();
  this.cache.expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
  this.cache.isValid = true;
};

AnalyticsSchema.methods.invalidateCache = function() {
  this.cache.isValid = false;
  this.cache.expiresAt = new Date(); // Expired immediately
};

AnalyticsSchema.methods.addComparison = function(label, current, previous) {
  const change = current - previous;
  const changePercent = previous !== 0 ? (change / previous) * 100 : 0;

  this.data.comparisons.push({
    label,
    current,
    previous,
    change,
    changePercent
  });
};

AnalyticsSchema.methods.calculateQualityScore = function() {
  let score = 100;

  // Penalize for missing data
  const requiredFields = ['title', 'data.metrics.count'];
  requiredFields.forEach(field => {
    const value = field.split('.').reduce((obj, key) => obj?.[key], this);
    if (!value) score -= 20;
  });

  // Penalize for low data completeness
  if (this.quality.dataCompleteness < 80) {
    score -= (80 - this.quality.dataCompleteness) / 2;
  }

  // Penalize for validation errors
  score -= (this.quality.validationErrors.length * 10);

  this.quality.confidenceScore = Math.max(0, Math.min(100, score));
};

// Static methods
AnalyticsSchema.statics.findByType = function(type, limit = 10) {
  return this.find({ type })
    .sort({ 'processing.generatedAt': -1 })
    .limit(limit);
};

AnalyticsSchema.statics.findExpiredCache = function() {
  return this.find({
    $or: [
      { 'cache.expiresAt': { $lt: new Date() } },
      { 'cache.isValid': false }
    ]
  });
};

AnalyticsSchema.statics.getAnalyticsOverview = function() {
  return this.aggregate([
    {
      $group: {
        _id: '$type',
        count: { $sum: 1 },
        latest: { $max: '$processing.generatedAt' },
        avgProcessingTime: { $avg: '$processing.processingTime' }
      }
    },
    {
      $sort: { count: -1 }
    }
  ]);
};

// Pre-save middleware
AnalyticsSchema.pre('save', function(next) {
  // Calculate metrics if data points exist
  if (this.data.dataPoints && this.data.dataPoints.length > 0) {
    this.calculateMetrics();
    this.analyzeTrend();
  }

  // Calculate quality score
  this.calculateQualityScore();

  // Set cache expiration if not set
  if (!this.cache.expiresAt) {
    this.refreshCache();
  }

  next();
});

module.exports = mongoose.model('Analytics', AnalyticsSchema);