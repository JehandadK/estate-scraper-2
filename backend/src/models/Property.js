const mongoose = require('mongoose');
const crypto = require('crypto');
const { get, set, isEqual, cloneDeep } = require('lodash');
const { PROPERTY_STATUS, PROPERTY_TYPES, PROPERTY_TYPE_METADATA } = require('../../../shared/types');

const VERSION_HISTORY_LIMIT = 20;
const TRACKED_FIELDS = [
  'title',
  'description',
  'source',
  'price.current',
  'price.original',
  'price.currency',
  'details.propertyType',
  'details.status',
  'details.bedrooms',
  'details.bathrooms',
  'details.area.total',
  'details.area.lot',
  'details.area.unit',
  'location.address',
  'location.city',
  'location.state',
  'location.zipCode',
  'location.country',
  'features',
  'images'
];

const PropertySchema = new mongoose.Schema({
  // Core identification
  url: {
    type: String,
    required: true,
    unique: true,
    index: true,
    trim: true
  },

  externalId: {
    type: String,
    index: true,
    sparse: true, // Allow null values but enforce uniqueness when present
    trim: true
  },

  // Source information
  source: {
    type: String,
    required: true,
    index: true,
    trim: true
  },

  // Basic property information
  title: {
    type: String,
    trim: true
  },

  description: {
    type: String,
    trim: true
  },

  // Financial data
  price: {
    current: {
      type: Number,
      min: 0
    },
    original: {
      type: Number,
      min: 0
    },
    currency: {
      type: String,
      default: 'JPY',
      uppercase: true
    }
  },

  // Property details
  details: {
    bedrooms: {
      type: Number,
      min: 0
    },
    bathrooms: {
      type: Number,
      min: 0
    },
    area: {
      total: Number, // in square feet
      lot: Number,   // lot size in square feet
      unit: {
        type: String,
        default: 'sqm'
      }
    },
    yearBuilt: {
      type: Number,
      min: 1800,
      max: new Date().getFullYear() + 2
    },
    propertyType: {
      type: String,
      enum: Object.values(PROPERTY_TYPES),
      default: PROPERTY_TYPES.OTHER
    },
    status: {
      type: String,
      enum: Object.values(PROPERTY_STATUS),
      default: PROPERTY_STATUS.UNKNOWN,
      index: true
    }
  },

  // Location information
  location: {
    address: {
      type: String,
      trim: true
    },
    city: {
      type: String,
      trim: true,
      index: true
    },
    state: {
      type: String,
      trim: true,
      index: true
    },
    zipCode: {
      type: String,
      trim: true,
      index: true
    },
    country: {
      type: String,
      trim: true,
      default: 'JP'
    },
    coordinates: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point'
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        index: '2dsphere'
      }
    },
    neighborhood: {
      type: String,
      trim: true
    }
  },

  // Media and additional data
  images: [{
    url: String,
    caption: String,
    isPrimary: {
      type: Boolean,
      default: false
    }
  }],

  features: [String], // Array of property features

  version: {
    type: Number,
    default: 1,
    min: 1,
    index: true
  },

  history: {
    type: [{
      version: {
        type: Number,
        required: true
      },
      capturedAt: {
        type: Date,
        default: Date.now
      },
      changes: [{
        field: {
          type: String,
          required: true
        },
        previousValue: mongoose.Schema.Types.Mixed,
        newValue: mongoose.Schema.Types.Mixed
      }],
      snapshot: {
        type: mongoose.Schema.Types.Mixed
      },
      metadata: {
        source: String,
        sessionId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'ScrapingSession'
        },
        scrapedAt: Date
      }
    }],
    default: []
  },

  // Scraping metadata
  scrapingData: {
    scrapedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true
    },
    lastUpdated: {
      type: Date,
      default: Date.now
    },
    scrapingSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScrapingSession'
    },
    jobId: String,
    contentHash: String,
    rawData: {
      type: mongoose.Schema.Types.Mixed // Store original scraped data
    },
    selectors: {
      type: mongoose.Schema.Types.Mixed // Store selectors used for scraping
    }
  },

  // Analytics and enrichment (dashboard-enhanced data)
  analytics: {
    priceHistory: {
      type: [{
        price: Number,
        date: Date,
        source: String
      }],
      default: []
    },

    marketMetrics: {
      type: {
        pricePerSqft: Number,
        daysOnMarket: Number,
        priceChangePercent: Number,
        lastPriceChange: Date
      },
      default: {}
    },

    predictions: {
      type: {
        estimatedValue: Number,
        confidenceScore: Number,
        lastCalculated: Date
      },
      default: {}
    },

    tags: {
      type: [String],
      default: []
    },
    notes: {
      type: String,
      default: null
    },
    isBookmarked: {
      type: Boolean,
      default: false
    }
  },

  // Quality and validation
  dataQuality: {
    completenessScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0
    },
    validationErrors: {
      type: [String],
      default: []
    },
    lastValidated: Date
  }

}, {
  timestamps: true, // Adds createdAt and updatedAt
  collection: 'properties'
});

// Indexes for better query performance
PropertySchema.index({ 'location.city': 1, 'details.propertyType': 1 });
PropertySchema.index({ 'price.current': 1, 'details.status': 1 });
PropertySchema.index({ 'scrapingData.scrapedAt': -1 });
PropertySchema.index({ 'location.coordinates': '2dsphere' });
PropertySchema.index({ source: 1, 'scrapingData.scrapedAt': -1 });
PropertySchema.index({ url: 1, version: -1 });
PropertySchema.index({ 'scrapingData.contentHash': 1 });

// Compound index for common queries
PropertySchema.index({
  'location.city': 1,
  'details.propertyType': 1,
  'details.status': 1,
  'price.current': 1
});

// Virtual for calculated fields
PropertySchema.virtual('pricePerSqft').get(function() {
  if (this.price?.current && this.details?.area?.total) {
    return Math.round(this.price.current / this.details.area.total);
  }
  return null;
});

// Instance methods
PropertySchema.methods.calculateCompleteness = function() {
  const requiredFields = [
    'title', 'price.current', 'location.address', 'location.city',
    'details.bedrooms', 'details.bathrooms', 'details.area.total'
  ];

  let score = 0;
  const totalFields = requiredFields.length;

  requiredFields.forEach(field => {
    const value = field.split('.').reduce((obj, key) => obj?.[key], this);
    if (value !== null && value !== undefined && value !== '') {
      score++;
    }
  });

  return Math.round((score / totalFields) * 100);
};

PropertySchema.methods.addPriceHistory = function(price, source = 'scraper') {
  if (!this.analytics.priceHistory) {
    this.analytics.priceHistory = [];
  }

  this.analytics.priceHistory.push({
    price,
    date: new Date(),
    source
  });

  // Keep only last 50 price points
  if (this.analytics.priceHistory.length > 50) {
    this.analytics.priceHistory = this.analytics.priceHistory.slice(-50);
  }
};

PropertySchema.methods.updateMarketMetrics = function() {
  // Calculate price per sqft
  if (this.price?.current && this.details?.area?.total) {
    this.analytics.marketMetrics.pricePerSqft = this.pricePerSqft;
  }

  // Calculate days on market
  if (this.scrapingData.scrapedAt) {
    const now = new Date();
    const scrapedDate = new Date(this.scrapingData.scrapedAt);
    this.analytics.marketMetrics.daysOnMarket = Math.floor((now - scrapedDate) / (1000 * 60 * 60 * 24));
  }

  // Update data quality score
  this.dataQuality.completenessScore = this.calculateCompleteness();
  this.dataQuality.lastValidated = new Date();
};

// Pre-save middleware
PropertySchema.pre('save', function(next) {
  this.scrapingData = this.scrapingData || {};
  this.scrapingData.lastUpdated = new Date();

  this.analytics = this.analytics || {};
  if (!Array.isArray(this.analytics.priceHistory)) {
    this.analytics.priceHistory = [];
  }
  this.analytics.marketMetrics = this.analytics.marketMetrics || {};
  this.analytics.predictions = this.analytics.predictions || {};
  if (!Array.isArray(this.analytics.tags)) {
    this.analytics.tags = [];
  }

  this.dataQuality = this.dataQuality || { completenessScore: 0, validationErrors: [] };
  if (!Array.isArray(this.dataQuality.validationErrors)) {
    this.dataQuality.validationErrors = [];
  }

  // Update market metrics based on latest data
  this.updateMarketMetrics();

  next();
});

// Static methods
PropertySchema.statics.findByLocation = function(city, state, limit = 10) {
  return this.find({
    'location.city': new RegExp(city, 'i'),
    'location.state': new RegExp(state, 'i')
  }).limit(limit);
};

PropertySchema.statics.findInPriceRange = function(minPrice, maxPrice, options = {}) {
  const query = {
    'price.current': {
      $gte: minPrice,
      $lte: maxPrice
    }
  };

  if (options.propertyType) {
    query['details.propertyType'] = options.propertyType;
  }

  if (options.city) {
    query['location.city'] = new RegExp(options.city, 'i');
  }

  return this.find(query);
};

PropertySchema.statics.getMarketStats = function(location = {}) {
  const pipeline = [
    { $match: location },
    {
      $group: {
        _id: null,
        avgPrice: { $avg: '$price.current' },
        minPrice: { $min: '$price.current' },
        maxPrice: { $max: '$price.current' },
        totalProperties: { $sum: 1 },
        avgBedrooms: { $avg: '$details.bedrooms' },
        avgBathrooms: { $avg: '$details.bathrooms' },
        avgArea: { $avg: '$details.area.total' }
      }
    }
  ];

  return this.aggregate(pipeline);
};

PropertySchema.statics.upsertFromScraper = async function upsertFromScraper(scrapedProperty, context = {}) {
  if (!scrapedProperty) {
    throw new Error('Scraped property payload is required');
  }

  let normalized = normalizeScrapedProperty(scrapedProperty, context);

  if (!normalized.url) {
    throw new Error('Scraped property must include a URL');
  }

  let contentHash = computeContentHash(buildHashPayload(normalized));
  normalized.scrapingData.contentHash = contentHash;

  const query = normalized.externalId
    ? { externalId: normalized.externalId }
    : { url: normalized.url };

  let property = await this.findOne(query);

  if (!property) {
    const analytics = {
      priceHistory: normalized.price.current
        ? [{ price: normalized.price.current, date: new Date(), source: normalized.source }]
        : [],
      marketMetrics: {},
      predictions: {},
      tags: [],
      notes: null,
      isBookmarked: false
    };

    const document = await this.create({
      ...normalized,
      analytics
    });

    return {
      status: 'created',
      property: document,
      changedFields: []
    };
  }

  fillMissingWithPrevious(property, normalized);
  contentHash = computeContentHash(buildHashPayload(normalized));
  normalized.scrapingData.contentHash = contentHash;

  const previousHash = get(property, 'scrapingData.contentHash');
  const changes = buildChangeSet(property, normalized);

  if (previousHash === contentHash || changes.length === 0) {
    property.scrapingData = {
      ...property.scrapingData,
      ...normalized.scrapingData,
      contentHash
    };

    await property.save();

    return {
      status: 'unchanged',
      property,
      changedFields: []
    };
  }

  property.history.push({
    version: property.version,
    capturedAt: new Date(),
    changes,
    snapshot: buildSnapshot(property),
    metadata: {
      source: property.source,
      sessionId: property.scrapingData?.scrapingSessionId || null,
      scrapedAt: property.scrapingData?.scrapedAt || null
    }
  });

  if (property.history.length > VERSION_HISTORY_LIMIT) {
    property.history = property.history.slice(-VERSION_HISTORY_LIMIT);
  }

  if (normalized.source) {
    property.source = normalized.source;
  }
  if (normalized.title) {
    property.title = normalized.title;
  }
  if (normalized.description) {
    property.description = normalized.description;
  }

  property.price = mergePreserving(property.price, normalized.price);
  property.details = mergePreserving(property.details, normalized.details);
  property.location = mergePreserving(property.location, normalized.location);
  property.images = normalized.images;
  property.features = normalized.features;
  property.scrapingData = {
    ...property.scrapingData,
    ...normalized.scrapingData,
    contentHash
  };

  if (normalized.externalId && normalized.externalId !== property.externalId) {
    property.externalId = normalized.externalId;
  }

  if (changes.some(change => change.field === 'price.current') && normalized.price.current) {
    property.addPriceHistory(normalized.price.current, normalized.source);
  }

  property.version += 1;

  property.markModified('price');
  property.markModified('details');
  property.markModified('location');
  property.markModified('images');
  property.markModified('features');
  property.markModified('scrapingData');

  await property.save();

  return {
    status: 'updated',
    property,
    changedFields: changes
  };
};

function parseNumeric(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const stringValue = String(value).trim();
  if (!stringValue) {
    return null;
  }
  const cleaned = stringValue
    .replace(/[\s,]/g, '')
    .replace(/[^0-9.\-]/g, '');

  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseCount(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  const match = String(value).match(/([0-9]+)/);
  return match ? parseInt(match[1], 10) : null;
}

function parsePrice(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value) : null;
  }

  const str = String(value);
  let total = 0;

  const okuMatch = str.match(/([0-9.,]+)\s*億/);
  if (okuMatch) {
    const okuValue = parseFloat(okuMatch[1].replace(/,/g, ''));
    if (Number.isFinite(okuValue)) {
      total += okuValue * 100000000;
    }
  }

  const manMatch = str.match(/([0-9.,]+)\s*万/);
  if (manMatch) {
    const manValue = parseFloat(manMatch[1].replace(/,/g, ''));
    if (Number.isFinite(manValue)) {
      total += manValue * 10000;
    }
  }

  if (total > 0) {
    return Math.round(total);
  }

  const numeric = parseNumeric(str.replace(/[^0-9.,-]/g, ''));
  return numeric !== null ? Math.round(numeric) : null;
}

function parseArea(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  const str = String(value);
  const tsuboMatch = str.match(/([0-9.,]+)\s*坪/);
  if (tsuboMatch) {
    const tsubo = parseFloat(tsuboMatch[1].replace(/,/g, ''));
    if (Number.isFinite(tsubo)) {
      return Math.round(tsubo * 3.30579 * 100) / 100;
    }
  }

  const sqmMatch = str.match(/([0-9.,]+)\s*(㎡|m2|m²)/i);
  if (sqmMatch) {
    const sqm = parseFloat(sqmMatch[1].replace(/,/g, ''));
    return Number.isFinite(sqm) ? sqm : null;
  }

  return parseNumeric(str);
}

function normalizeFeatures(features) {
  if (!features) {
    return [];
  }

  const list = Array.isArray(features)
    ? features
    : String(features).split(/[,|\/\n、]/);

  const normalized = list
    .map(item => (item ? String(item).trim() : ''))
    .filter(Boolean);

  return Array.from(new Set(normalized));
}

function normalizeImages(images) {
  if (!images) {
    return [];
  }

  const list = Array.isArray(images) ? images : [images];

  return list
    .map((item, index) => {
      if (!item) {
        return null;
      }

      if (typeof item === 'string') {
        const url = item.trim();
        if (!url) {
          return null;
        }
        return {
          url,
          caption: null,
          isPrimary: index === 0
        };
      }

      if (typeof item === 'object') {
        const url = (item.url || item.src || '').trim();
        if (!url) {
          return null;
        }
        return {
          url,
          caption: item.caption || item.alt || null,
          isPrimary: typeof item.isPrimary === 'boolean' ? item.isPrimary : index === 0
        };
      }

      return null;
    })
    .filter(Boolean);
}

function detectPropertyStatus(rawStatus) {
  if (!rawStatus) {
    return PROPERTY_STATUS.UNKNOWN;
  }

  const text = String(rawStatus).toLowerCase();

  if (text.includes('成約') || text.includes('sold')) {
    return PROPERTY_STATUS.SOLD;
  }
  if (text.includes('契約') || text.includes('商談') || text.includes('under contract')) {
    return PROPERTY_STATUS.UNDER_CONTRACT;
  }
  if (text.includes('公開') || text.includes('募集中') || text.includes('available') || text.includes('販売中')) {
    return PROPERTY_STATUS.AVAILABLE;
  }
  if (text.includes('停止') || text.includes('終了') || text.includes('withdrawn') || text.includes('掲載終了')) {
    return PROPERTY_STATUS.WITHDRAWN;
  }

  return PROPERTY_STATUS.UNKNOWN;
}

function detectPropertyType(rawType, fallbackType, context = {}) {
  const segments = [
    rawType,
    fallbackType,
    context.propertyTypeHint,
    context.title,
    context.description
  ].filter(Boolean);

  const haystackRaw = segments.join(' ');
  const haystackLower = haystackRaw.toLowerCase();

  for (const [type, meta] of Object.entries(PROPERTY_TYPE_METADATA)) {
    if (meta.searchKeywords.some(keyword => haystackRaw.includes(keyword) || haystackLower.includes(keyword.toLowerCase()))) {
      return type;
    }
  }

  if (haystackRaw.includes('土地') || haystackLower.includes('land') || haystackLower.includes('tochi')) {
    return PROPERTY_TYPES.LAND;
  }

  if (haystackRaw.includes('新築')) {
    if (haystackRaw.includes('マンション') || haystackLower.includes('apartment') || haystackLower.includes('condo')) {
      return PROPERTY_TYPES.APARTMENT_NEW;
    }
    return PROPERTY_TYPES.HOUSE_NEW;
  }

  if (haystackRaw.includes('中古')) {
    if (haystackRaw.includes('マンション') || haystackLower.includes('apartment')) {
      return PROPERTY_TYPES.APARTMENT_OLD;
    }
    return PROPERTY_TYPES.HOUSE_OLD;
  }

  if (haystackRaw.includes('マンション') || haystackLower.includes('apartment')) {
    return fallbackType && Object.values(PROPERTY_TYPES).includes(fallbackType)
      ? fallbackType
      : PROPERTY_TYPES.APARTMENT_OLD;
  }

  if (haystackRaw.includes('戸建') || haystackLower.includes('house') || haystackRaw.includes('一戸建')) {
    return fallbackType && Object.values(PROPERTY_TYPES).includes(fallbackType)
      ? fallbackType
      : PROPERTY_TYPES.HOUSE_OLD;
  }

  if (fallbackType && Object.values(PROPERTY_TYPES).includes(fallbackType)) {
    return fallbackType;
  }

  return PROPERTY_TYPES.OTHER;
}

function computeContentHash(payload) {
  return crypto.createHash('sha1').update(JSON.stringify(payload)).digest('hex');
}

function buildSnapshot(property) {
  return {
    title: property.title,
    description: property.description,
    source: property.source,
    price: cloneDeep(property.price),
    details: cloneDeep(property.details),
    location: cloneDeep(property.location),
    features: cloneDeep(property.features),
    images: cloneDeep(property.images)
  };
}

function buildChangeSet(previousDoc, nextData) {
  const changes = [];

  for (const path of TRACKED_FIELDS) {
    const previousValue = get(previousDoc, path);
    const nextValue = get(nextData, path);

    if (!isEqual(previousValue, nextValue)) {
      changes.push({ field: path, previousValue, newValue: nextValue });
    }
  }

  return changes;
}

function mergePreserving(existing = {}, incoming = {}) {
  const base = existing ? cloneDeep(existing) : {};

  Object.entries(incoming || {}).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      base[key] = value;
      return;
    }

    if (value && typeof value === 'object' && !Array.isArray(value)) {
      base[key] = mergePreserving(base[key] || {}, value);
      return;
    }

    if (value !== undefined && value !== null) {
      base[key] = value;
    }
  });

  return base;
}

function fillMissingWithPrevious(previousDoc, nextData) {
  TRACKED_FIELDS.forEach((path) => {
    const nextValue = get(nextData, path);
    if (nextValue === null || nextValue === undefined) {
      const previousValue = get(previousDoc, path);
      if (previousValue !== undefined && previousValue !== null) {
        set(nextData, path, previousValue);
      }
    }
  });
}

function buildHashPayload(data) {
  return {
    title: data.title,
    description: data.description,
    price: data.price,
    details: data.details,
    location: data.location,
    features: data.features,
    images: data.images
  };
}

function normalizeScrapedProperty(scrapedProperty, context = {}) {
  const source = (context.source || scrapedProperty.source || 'unknown').trim();
  const scrapedAt = context.scrapedAt
    ? new Date(context.scrapedAt)
    : scrapedProperty.scrapedAt
      ? new Date(scrapedProperty.scrapedAt)
      : new Date();

  const propertyType = detectPropertyType(
    scrapedProperty.propertyType || scrapedProperty.type || scrapedProperty.category,
    context.propertyType,
    {
      title: scrapedProperty.title,
      description: scrapedProperty.description,
      propertyTypeHint: context.propertyType
    }
  );

  const status = detectPropertyStatus(
    scrapedProperty.status || scrapedProperty.details?.status || context.status
  );

  const bedrooms = parseCount(scrapedProperty.bedrooms ?? scrapedProperty.details?.bedrooms);
  const bathrooms = parseCount(scrapedProperty.bathrooms ?? scrapedProperty.details?.bathrooms);
  const yearBuilt = parseCount(scrapedProperty.yearBuilt ?? scrapedProperty.details?.yearBuilt);
  const totalArea = parseArea(scrapedProperty.details?.area?.total ?? scrapedProperty.area ?? scrapedProperty.floorArea);
  const lotArea = parseArea(scrapedProperty.details?.area?.lot ?? scrapedProperty.lotArea);

  const location = {
    address: scrapedProperty.address || scrapedProperty.location || null,
    city: scrapedProperty.city || context.city || null,
    state: scrapedProperty.state || context.state || null,
    zipCode: scrapedProperty.zipCode || scrapedProperty.postalCode || null,
    country: scrapedProperty.country || context.country || 'JP',
    neighborhood: scrapedProperty.neighborhood || scrapedProperty.areaName || null
  };

  if (Array.isArray(scrapedProperty.coordinates) && scrapedProperty.coordinates.length === 2) {
    const coords = scrapedProperty.coordinates.map(coord => parseFloat(coord));
    if (coords.every(Number.isFinite)) {
      location.coordinates = {
        type: 'Point',
        coordinates: coords
      };
    }
  }

  Object.keys(location).forEach((key) => {
    const value = location[key];
    if (value === null || value === undefined || value === '') {
      delete location[key];
    }
  });

  const priceCurrent = parsePrice(scrapedProperty.price?.current ?? scrapedProperty.price ?? scrapedProperty.listPrice);
  const priceOriginal = parsePrice(scrapedProperty.price?.original ?? scrapedProperty.originalPrice);

  const normalized = {
    url: scrapedProperty.url ? String(scrapedProperty.url).trim() : null,
    externalId: scrapedProperty.externalId || scrapedProperty.id || null,
    source,
    title: scrapedProperty.title ? String(scrapedProperty.title).trim() : null,
    description: scrapedProperty.description ? String(scrapedProperty.description).trim() : null,
    price: {
      current: priceCurrent,
      original: priceOriginal,
      currency: scrapedProperty.price?.currency || scrapedProperty.currency || 'JPY'
    },
    details: {
      bedrooms,
      bathrooms,
      area: {
        total: totalArea,
        lot: lotArea,
        unit: 'sqm'
      },
      yearBuilt,
      propertyType,
      status
    },
    location,
    images: normalizeImages(scrapedProperty.images),
    features: normalizeFeatures(scrapedProperty.features),
    scrapingData: {
      scrapedAt,
      lastUpdated: new Date(),
      scrapingSessionId: context.sessionId || null,
      selectors: context.selectors || scrapedProperty.selectors || null,
      rawData: scrapedProperty.rawData || scrapedProperty,
      jobId: context.jobId || null
    }
  };

  return normalized;
}

module.exports = mongoose.model('Property', PropertySchema);
