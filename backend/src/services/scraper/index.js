const { ScraperManager } = require('./ScraperManager');
const { createLogger } = require('../../utils/logger');

const logger = createLogger('SCRAPER_SERVICE');

// Initialize scraper manager
let scraperManager = null;

function initializeScraperService(config = {}) {
  try {
    const scraperConfig = {
      headless: process.env.NODE_ENV === 'production',
      delayMin: parseInt(process.env.SCRAPER_DELAY_MIN) || 1000,
      delayMax: parseInt(process.env.SCRAPER_DELAY_MAX) || 3000,
      timeout: parseInt(process.env.SCRAPER_TIMEOUT) || 30000,
      concurrentLimit: parseInt(process.env.SCRAPER_CONCURRENT_LIMIT) || 3,
      userAgent: process.env.SCRAPER_USER_AGENT || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      maxWorkers: config.maxWorkers || 3,
      ...config
    };

    scraperManager = new ScraperManager(scraperConfig);

    // Start scheduled scraping if enabled
    if (process.env.SCRAPER_SCHEDULE) {
      scraperManager.startScheduledScraping(process.env.SCRAPER_SCHEDULE);
    }

    logger.info('Scraper service initialized successfully', {
      config: { ...scraperConfig, userAgent: '***' }
    });

    return scraperManager;
  } catch (error) {
    logger.error('Failed to initialize scraper service', error);
    throw error;
  }
}

function getScraperManager() {
  if (!scraperManager) {
    throw new Error('Scraper service not initialized. Call initializeScraperService() first.');
  }
  return scraperManager;
}

// Graceful shutdown
async function shutdownScraperService() {
  if (scraperManager) {
    logger.info('Shutting down scraper service...');
    await scraperManager.cleanup();
    scraperManager = null;
    logger.info('Scraper service shut down complete');
  }
}

module.exports = {
  initializeScraperService,
  getScraperManager,
  shutdownScraperService,
  ScraperManager
};