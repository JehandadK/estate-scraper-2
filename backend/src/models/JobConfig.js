const mongoose = require('mongoose');
const { PROPERTY_TYPES, WEBSITE_TYPES, PARSER_TYPES } = require('../../../shared/types');

const jobConfigSchema = new mongoose.Schema({
  id: {
    type: String,
    required: true,
    unique: true
  },
  name: {
    type: String,
    required: true
  },
  website: {
    type: String,
    required: true,
    enum: Object.values(WEBSITE_TYPES)
  },
  propertyType: {
    type: String,
    required: true,
    enum: Object.values(PROPERTY_TYPES)
  },
  city: {
    type: String,
    required: false
  },
  url: {
    type: String,
    required: true
  },
  parserType: {
    type: String,
    required: true,
    enum: Object.values(PARSER_TYPES)
  },
  maxPages: {
    type: Number,
    default: 10,
    min: 0
  },
  isActive: {
    type: Boolean,
    default: true
  },
  isDefault: {
    type: Boolean,
    default: false
  },
  schedule: {
    enabled: {
      type: Boolean,
      default: false
    },
    cron: {
      type: String,
      default: '0 */6 * * *' // Every 6 hours
    }
  },
  selectors: {
    listItem: {
      type: String,
      default: '.listing-item'
    },
    title: {
      type: String,
      default: '.property-title'
    },
    price: {
      type: String,
      default: '.property-price'
    },
    description: {
      type: String,
      default: '.property-description'
    },
    details: {
      type: String,
      default: '.property-details'
    },
    nextPage: {
      type: String,
      default: '.pagination .next'
    }
  },
  metadata: {
    lastRun: {
      type: Date,
      default: null
    },
    lastSuccess: {
      type: Date,
      default: null
    },
    totalRuns: {
      type: Number,
      default: 0
    },
    successfulRuns: {
      type: Number,
      default: 0
    },
    averageProperties: {
      type: Number,
      default: 0
    }
  }
}, {
  timestamps: true
});

// Index for efficient querying
jobConfigSchema.index({ website: 1, propertyType: 1 });
jobConfigSchema.index({ isActive: 1, isDefault: 1 });
jobConfigSchema.index({ 'schedule.enabled': 1 });

// Methods
jobConfigSchema.methods.updateMetadata = function(success, propertiesCount = 0) {
  this.metadata.lastRun = new Date();
  this.metadata.totalRuns += 1;

  if (success) {
    this.metadata.lastSuccess = new Date();
    this.metadata.successfulRuns += 1;

    // Update average properties (rolling average)
    const totalSuccessful = this.metadata.successfulRuns;
    const currentAvg = this.metadata.averageProperties || 0;
    this.metadata.averageProperties = Math.round(
      (currentAvg * (totalSuccessful - 1) + propertiesCount) / totalSuccessful
    );
  }

  return this.save();
};

// Static methods
jobConfigSchema.statics.getDefaultJobs = function() {
  return this.find({ isDefault: true, isActive: true }).sort({ createdAt: 1 });
};

jobConfigSchema.statics.getActiveJobs = function() {
  return this.find({ isActive: true }).sort({ createdAt: 1 });
};

jobConfigSchema.statics.getScheduledJobs = function() {
  return this.find({
    isActive: true,
    'schedule.enabled': true
  }).sort({ 'metadata.lastRun': 1 });
};

module.exports = mongoose.model('JobConfig', jobConfigSchema);
