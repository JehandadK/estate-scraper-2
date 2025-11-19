const NodeCache = require('node-cache');
const crypto = require('crypto');
const { createLogger } = require('../utils/logger');

const logger = createLogger('CACHE');

class CacheService {
  constructor(options = {}) {
    this.cache = new NodeCache({
      stdTTL: options.defaultTTL || 3600, // 1 hour default
      checkperiod: options.checkPeriod || 600, // Check every 10 minutes
      useClones: false, // Better performance
      deleteOnExpire: true,
      enableLegacyCallbacks: false
    });

    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0
    };

    // Setup event listeners
    this.cache.on('set', (key, value) => {
      this.stats.sets++;
      logger.debug(`Cache SET: ${key}`);
    });

    this.cache.on('del', (key, value) => {
      this.stats.deletes++;
      logger.debug(`Cache DELETE: ${key}`);
    });

    this.cache.on('expired', (key, value) => {
      logger.debug(`Cache EXPIRED: ${key}`);
    });

    logger.info('Cache service initialized');
  }

  // Generate cache key from URL and options
  generateKey(url, options = {}) {
    const keyData = {
      url: url,
      selectors: options.selectors,
      maxPages: options.maxPages,
      timestamp: Math.floor(Date.now() / (1000 * 60 * 15)) // 15-minute buckets
    };

    const keyString = JSON.stringify(keyData);
    return crypto.createHash('md5').update(keyString).digest('hex');
  }

  // Get cached data
  get(key) {
    const value = this.cache.get(key);
    if (value !== undefined) {
      this.stats.hits++;
      logger.debug(`Cache HIT: ${key}`);
      return value;
    } else {
      this.stats.misses++;
      logger.debug(`Cache MISS: ${key}`);
      return null;
    }
  }

  // Set cached data
  set(key, value, ttl = null) {
    const success = this.cache.set(key, value, ttl);
    if (success) {
      logger.debug(`Cache SET successful: ${key}${ttl ? ` (TTL: ${ttl}s)` : ''}`);
    } else {
      logger.warn(`Cache SET failed: ${key}`);
    }
    return success;
  }

  // Delete cached data
  delete(key) {
    const deleted = this.cache.del(key);
    logger.debug(`Cache DELETE: ${key} (${deleted ? 'success' : 'not found'})`);
    return deleted > 0;
  }

  // Check if key exists
  has(key) {
    return this.cache.has(key);
  }

  // Get multiple keys
  mget(keys) {
    return this.cache.mget(keys);
  }

  // Set multiple key-value pairs
  mset(keyValuePairs) {
    return this.cache.mset(keyValuePairs);
  }

  // Get cache statistics
  getStats() {
    return {
      ...this.stats,
      keys: this.cache.keys().length,
      hitRate: this.stats.hits / (this.stats.hits + this.stats.misses) || 0
    };
  }

  // Get all cache keys
  keys() {
    return this.cache.keys();
  }

  // Clear all cache
  flushAll() {
    this.cache.flushAll();
    logger.info('Cache cleared');
  }

  // Get TTL for a key
  getTTL(key) {
    return this.cache.getTtl(key);
  }

  // Cache with automatic key generation
  cacheUrl(url, data, options = {}) {
    const key = this.generateKey(url, options);
    const ttl = options.ttl || null;
    return this.set(key, {
      url,
      data,
      timestamp: Date.now(),
      options
    }, ttl);
  }

  // Get cached URL data
  getCachedUrl(url, options = {}) {
    const key = this.generateKey(url, options);
    const cached = this.get(key);

    if (cached) {
      logger.info(`Using cached data for ${url} (age: ${Math.round((Date.now() - cached.timestamp) / 1000)}s)`);
      return cached.data;
    }

    return null;
  }

  // Cache page-specific data
  cachePage(url, pageNumber, data, options = {}) {
    const key = this.generateKey(url, { ...options, page: pageNumber });
    return this.set(key, {
      url,
      page: pageNumber,
      data,
      timestamp: Date.now(),
      options
    }, options.ttl || 1800); // 30 minutes for page data
  }

  // Get cached page data
  getCachedPage(url, pageNumber, options = {}) {
    const key = this.generateKey(url, { ...options, page: pageNumber });
    const cached = this.get(key);

    if (cached) {
      logger.info(`Using cached page ${pageNumber} for ${url}`);
      return cached.data;
    }

    return null;
  }

  // Cache property details
  cachePropertyDetails(propertyUrl, details, ttl = 7200) { // 2 hours for property details
    const key = crypto.createHash('md5').update(`property:${propertyUrl}`).digest('hex');
    return this.set(key, {
      url: propertyUrl,
      details,
      timestamp: Date.now()
    }, ttl);
  }

  // Get cached property details
  getCachedPropertyDetails(propertyUrl) {
    const key = crypto.createHash('md5').update(`property:${propertyUrl}`).digest('hex');
    const cached = this.get(key);

    if (cached) {
      logger.info(`Using cached property details for ${propertyUrl}`);
      return cached.details;
    }

    return null;
  }

  // Smart cache invalidation
  invalidatePattern(pattern) {
    const keys = this.keys().filter(key => key.includes(pattern));
    let deleted = 0;

    keys.forEach(key => {
      if (this.delete(key)) {
        deleted++;
      }
    });

    logger.info(`Invalidated ${deleted} cache entries matching pattern: ${pattern}`);
    return deleted;
  }

  // Cache health check
  healthCheck() {
    const stats = this.getStats();
    const isHealthy = stats.keys < 10000; // Prevent memory issues

    return {
      status: isHealthy ? 'healthy' : 'warning',
      stats,
      memoryUsage: process.memoryUsage(),
      recommendations: isHealthy ? [] : ['Consider reducing cache TTL or clearing old entries']
    };
  }
}

// Export singleton instance
const cacheService = new CacheService({
  defaultTTL: parseInt(process.env.CACHE_TTL) || 3600,
  checkPeriod: 600
});

module.exports = {
  CacheService,
  cacheService
};