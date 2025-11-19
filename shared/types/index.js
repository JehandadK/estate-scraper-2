// Shared types and constants for the estate scraper application

// Property status enumeration (aligned with common JP real estate terms)
const PROPERTY_STATUS = {
  AVAILABLE: 'available', // 公開中
  UNDER_CONTRACT: 'under_contract', // 商談中 / 契約中
  SOLD: 'sold', // 成約済み
  WITHDRAWN: 'withdrawn', // 掲載終了
  UNKNOWN: 'unknown'
};

// Property types with Japanese context identifiers
const PROPERTY_TYPES = {
  LAND: 'land', // 土地
  HOUSE_NEW: 'house_new', // 新築戸建 (新築一戸建て)
  HOUSE_OLD: 'house_old', // 中古戸建
  APARTMENT_NEW: 'apartment_new', // 新築マンション
  APARTMENT_OLD: 'apartment_old', // 中古マンション
  OTHER: 'other'
};

const PROPERTY_TYPE_METADATA = {
  [PROPERTY_TYPES.LAND]: {
    labelEn: 'Land',
    labelJa: '土地',
    searchKeywords: ['土地', '売地', '宅地']
  },
  [PROPERTY_TYPES.HOUSE_NEW]: {
    labelEn: 'New House',
    labelJa: '新築戸建',
    searchKeywords: ['新築戸建', '新築一戸建て']
  },
  [PROPERTY_TYPES.HOUSE_OLD]: {
    labelEn: 'Old House',
    labelJa: '中古戸建',
    searchKeywords: ['中古戸建', '中古住宅']
  },
  [PROPERTY_TYPES.APARTMENT_NEW]: {
    labelEn: 'New Apartment',
    labelJa: '新築マンション',
    searchKeywords: ['新築マンション']
  },
  [PROPERTY_TYPES.APARTMENT_OLD]: {
    labelEn: 'Old Apartment',
    labelJa: '中古マンション',
    searchKeywords: ['中古マンション']
  },
  [PROPERTY_TYPES.OTHER]: {
    labelEn: 'Other',
    labelJa: 'その他',
    searchKeywords: []
  }
};

// Scraping session status
const SCRAPING_STATUS = {
  PENDING: 'pending',
  QUEUED: 'queued',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  STOPPED: 'stopped'
};

// Analytics types
const ANALYTICS_TYPES = {
  PRICE_TREND: 'price_trend',
  MARKET_ANALYSIS: 'market_analysis',
  LOCATION_INSIGHT: 'location_insight',
  CUSTOM: 'custom'
};

// Log levels
const LOG_LEVELS = {
  ERROR: 'error',
  WARN: 'warn',
  INFO: 'info',
  DEBUG: 'debug',
  VERBOSE: 'verbose'
};

// API response status codes
const API_STATUS = {
  SUCCESS: 'success',
  ERROR: 'error',
  VALIDATION_ERROR: 'validation_error',
  NOT_FOUND: 'not_found',
  UNAUTHORIZED: 'unauthorized'
};

// Scraper configuration
const SCRAPER_CONFIG = {
  DEFAULT_DELAY_MIN: 1000,
  DEFAULT_DELAY_MAX: 3000,
  DEFAULT_TIMEOUT: 30000,
  DEFAULT_CONCURRENT_LIMIT: 3,
  MAX_RETRIES: 3,
  RETRY_DELAY: 5000
};

const WEBSITE_TYPES = {
  NIFTY: 'nifty',
  CUSTOM: 'custom'
};

const PARSER_TYPES = {
  SCRAPE_LIST: 'ScrapeList',
  SCRAPE_DETAIL: 'ScrapeDetail',
  SCRAPE_ALL: 'ScrapeAll'
};

module.exports = {
  PROPERTY_STATUS,
  PROPERTY_TYPES,
  PROPERTY_TYPE_METADATA,
  SCRAPING_STATUS,
  ANALYTICS_TYPES,
  LOG_LEVELS,
  API_STATUS,
  SCRAPER_CONFIG,
  WEBSITE_TYPES,
  PARSER_TYPES
};
