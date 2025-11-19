const cron = require('node-cron');
const { createLogger } = require('../../utils/logger');
const { ScrapingSession } = require('../../models');
const ScraperBase = require('./ScraperBase');
const { persistPropertiesFromScrape } = require('./propertyPersistence');

class ScraperManager extends ScraperBase {
  constructor(config = {}) {
    super(config);
    this.logger = createLogger('SCRAPER_MANAGER');
    this.scheduledTask = null;
    this.currentSession = null;
    this.workers = new Map();
    this.maxWorkers = config.maxWorkers || 3;
    this.queue = [];

    this.setupGracefulShutdown();
  }

  // Worker management
  createWorker(sessionId, config) {
    const worker = new PropertyScraper({
      ...this.config,
      ...config,
      sessionId
    });

    this.workers.set(sessionId, worker);
    return worker;
  }

  async removeWorker(sessionId) {
    const worker = this.workers.get(sessionId);
    if (worker) {
      await worker.stop();
      this.workers.delete(sessionId);
      this.logger.debug('Worker removed', { sessionId, activeWorkers: this.workers.size });
    }
  }

  // Queue management
  addToQueue(sessionData) {
    this.queue.push(sessionData);
    this.logger.info('Session added to queue', {
      sessionId: sessionData._id,
      queueLength: this.queue.length
    });
    this.processQueue();
  }

  async processQueue() {
    if (this.workers.size >= this.maxWorkers || this.queue.length === 0) {
      return;
    }

    const sessionData = this.queue.shift();
    await this.startScrapingSession(sessionData);
  }

  // Session management
  async startScrapingSession(sessionData) {
    try {
      const session = await ScrapingSession.findById(sessionData._id || sessionData);
      if (!session) {
        throw new Error('Session not found');
      }

      const sessionOptions = session.configuration || session.options || {};
      const targetUrls = Array.isArray(session.targets) && session.targets.length > 0
        ? session.targets
        : session.targetUrl
          ? [session.targetUrl]
          : sessionOptions.url
            ? [sessionOptions.url]
            : Array.isArray(sessionData.targets) && sessionData.targets.length > 0
              ? sessionData.targets
              : [];

      if (targetUrls.length === 0) {
        throw new Error('No target URLs provided for scraping session');
      }

      // Update session status
      session.status = 'running';
      session.startedAt = new Date();
      session.configuration = {
        ...sessionOptions,
        targetUrls,
        url: targetUrls[0],
        source: session.source
      };
      await session.save();

      const effectiveOptions = session.configuration || {};

      // Create and start worker
      const worker = this.createWorker(session._id, {
        ...effectiveOptions,
        targetUrls,
        targetUrl: targetUrls[0],
        source: session.source
      });
      await worker.start();

      // Run scraping
      const results = await worker.scrape();
      const scrapedData = Array.isArray(results.data) ? results.data : [];

      // Persist results to the database with version tracking
      const persistenceSummary = await persistPropertiesFromScrape(scrapedData, {
        sessionId: session._id,
        source: session.source || sessionOptions.source || 'scraper',
        jobId: session.jobId || effectiveOptions.jobId || null,
        propertyType: effectiveOptions.propertyType,
        selectors: effectiveOptions.selectors,
        city: effectiveOptions.city,
        state: effectiveOptions.state,
        country: effectiveOptions.country,
        scrapedAt: new Date()
      });

      results.persistence = persistenceSummary;

      // Update session with results
      session.status = 'completed';
      session.completedAt = new Date();
      session.duration = session.completedAt - session.startedAt;
      session.results = {
        propertiesFound: results.itemsScraped,
        propertiesProcessed: persistenceSummary.total,
        propertiesSkipped: persistenceSummary.unchanged,
        newProperties: persistenceSummary.created,
        updatedProperties: persistenceSummary.updated,
        errors: (results.errors || 0) + persistenceSummary.failed
      };
      session.stats = worker.getStats();
      await session.save();

      this.logger.info('Scraping session completed', {
        sessionId: session._id,
        duration: session.completedAt - session.startedAt,
        itemsScraped: results.itemsScraped,
        ...persistenceSummary
      });

      // Clean up worker
      await this.removeWorker(session._id);

      // Process next in queue
      this.processQueue();

    } catch (error) {
      this.logger.error('Scraping session failed', {
        sessionId: sessionData._id || sessionData,
        error: error.message
      });

      // Update session with error
      try {
        const session = await ScrapingSession.findById(sessionData._id || sessionData);
        if (session) {
          session.status = 'failed';
          session.error = error.message;
          session.completedAt = new Date();
          await session.save();
        }
      } catch (updateError) {
        this.logger.error('Failed to update session error', updateError);
      }

      // Remove failed worker and process next
      await this.removeWorker(sessionData._id || sessionData);
      this.processQueue();
    }
  }

  // Manual scraping
  async startScraping(sessionId, targets = ['default'], options = {}) {
    try {
      const sessionData = { _id: sessionId, targets, options };

      if (this.workers.size >= this.maxWorkers) {
        this.addToQueue(sessionData);
        return { queued: true, position: this.queue.length };
      }

      await this.startScrapingSession(sessionData);
      return { started: true };
    } catch (error) {
      this.logger.error('Failed to start manual scraping', error);
      throw error;
    }
  }

  // Stop scraping
  async stopScraping(sessionId = null) {
    if (sessionId) {
      // Stop specific session
      await this.removeWorker(sessionId);

      // Update session status
      try {
        const session = await ScrapingSession.findById(sessionId);
        if (session && session.status === 'running') {
          session.status = 'cancelled';
          session.completedAt = new Date();
          await session.save();
        }
      } catch (error) {
        this.logger.error('Failed to update cancelled session', error);
      }
    } else {
      // Stop all sessions
      for (const [workerId] of this.workers) {
        await this.removeWorker(workerId);
      }
      this.queue = [];
      this.logger.info('All scraping sessions stopped');
    }
  }

  // Scheduled scraping
  startScheduledScraping(cronExpression = null) {
    const schedule = cronExpression || process.env.SCRAPER_SCHEDULE || '0 */6 * * *';

    if (this.scheduledTask) {
      this.scheduledTask.stop();
    }

    this.scheduledTask = cron.schedule(schedule, async () => {
      this.logger.info('Starting scheduled scraping');

      try {
        // Create new scheduled session
        const targetUrl = process.env.TARGET_WEBSITE_SEARCH_URL || 'https://example.com/search';
        const session = new ScrapingSession({
          status: 'queued',
          source: 'scheduler',
          targetUrl,
          targets: [targetUrl],
          triggeredBy: 'scheduled',
          targetType: 'list',
          configuration: {
            url: targetUrl,
            parserType: 'ScrapeList',
            comprehensive: true
          }
        });
        await session.save();

        // Add to processing queue
        this.addToQueue(session);
      } catch (error) {
        this.logger.error('Scheduled scraping failed to start', error);
      }
    }, {
      scheduled: false
    });

    this.scheduledTask.start();
    this.logger.info('Scheduled scraping started', { schedule });
  }

  stopScheduledScraping() {
    if (this.scheduledTask) {
      this.scheduledTask.stop();
      this.scheduledTask = null;
      this.logger.info('Scheduled scraping stopped');
    }
  }

  // Status and monitoring
  getStatus() {
    return {
      isRunning: this.isRunning,
      activeWorkers: this.workers.size,
      maxWorkers: this.maxWorkers,
      queueLength: this.queue.length,
      scheduledTaskActive: !!this.scheduledTask,
      stats: this.getStats(),
      workers: Array.from(this.workers.keys())
    };
  }

  async getSessionStats() {
    try {
      const stats = await ScrapingSession.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 }
          }
        }
      ]);

      const recent = await ScrapingSession.find({
        createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      }).countDocuments();

      return {
        byStatus: stats,
        recentSessions: recent,
        totalSessions: await ScrapingSession.countDocuments()
      };
    } catch (error) {
      this.logger.error('Failed to get session stats', error);
      return null;
    }
  }

  // Cleanup and shutdown
  setupGracefulShutdown() {
    const shutdown = async () => {
      this.logger.info('Graceful shutdown initiated');

      this.stopScheduledScraping();
      await this.stopScraping(); // Stop all sessions

      this.logger.info('Scraper manager shut down complete');
      process.exit(0);
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  }

  async cleanup() {
    await this.stopScraping();
    this.stopScheduledScraping();
    await super.cleanup();
  }
}

// Property-specific scraper implementation
class PropertyScraper extends ScraperBase {
  constructor(config = {}) {
    super(config);
    this.logger = createLogger('PROPERTY_SCRAPER');
    this.sessionId = config.sessionId;
  }

  async scrape() {
    try {
      await this.start();

      const targetUrls = this.getTargetUrls();
      const results = {
        itemsScraped: 0,
        errors: 0,
        data: []
      };

      for (const url of targetUrls) {
        try {
          const page = await this.createPage();
          const pageResults = await this.scrapePage(page, url);

          results.data.push(...pageResults);
          results.itemsScraped += pageResults.length;

          await this.closePage(page);
          await this.delay(); // Rate limiting
        } catch (error) {
          this.logger.error('Failed to scrape page', { url, error: error.message });
          results.errors++;
        }
      }

      return results;
    } catch (error) {
      this.logger.error('Scraping failed', error);
      throw error;
    } finally {
      await this.stop();
    }
  }

  async scrapePage(page, url) {
    try {
      await this.navigateWithRetry(page, url);

      // Wait for content to load
      await this.waitForSelector(page, process.env.TARGET_WEBSITE_LISTINGS_SELECTOR || '.listing-item');

      // Extract property listings
      const listings = await this.extractMultiple(
        page,
        process.env.TARGET_WEBSITE_LISTINGS_SELECTOR || '.listing-item',
        async (element) => {
          return await this.extractPropertyData(element, page);
        }
      );

      this.logger.info('Page scraped successfully', {
        url,
        listingsFound: listings.length
      });

      return listings;
    } catch (error) {
      this.logger.error('Page scraping failed', { url, error: error.message });
      return [];
    }
  }

  async extractPropertyData(element, page) {
    // Extract property information
    // This should be customized based on the target website structure
    try {
      const data = await page.evaluate((el) => {
        const getText = (selector) => {
          const elem = el.querySelector(selector);
          return elem ? elem.textContent.trim() : null;
        };

        const getAttr = (selector, attr) => {
          const elem = el.querySelector(selector);
          return elem ? elem.getAttribute(attr) : null;
        };

        return {
          title: getText('.property-title, .listing-title, h3, h4'),
          price: getText('.price, .property-price, .listing-price'),
          location: getText('.location, .address, .property-location'),
          bedrooms: getText('.bedrooms, .beds'),
          bathrooms: getText('.bathrooms, .baths'),
          area: getText('.area, .size, .sqft'),
          description: getText('.description, .property-description'),
          url: getAttr('a', 'href'),
          imageUrl: getAttr('img', 'src'),
          scrapedAt: new Date().toISOString()
        };
      }, element);

      // Clean and validate data
      return this.cleanPropertyData(data);
    } catch (error) {
      this.logger.error('Property data extraction failed', error);
      return null;
    }
  }

  cleanPropertyData(data) {
    if (!data) return null;

    // Clean price
    if (data.price) {
      data.price = parseFloat(data.price.replace(/[^0-9.]/g, '')) || null;
    }

    // Clean numeric fields
    if (data.bedrooms) {
      data.bedrooms = parseInt(data.bedrooms.replace(/[^0-9]/g, '')) || null;
    }

    if (data.bathrooms) {
      data.bathrooms = parseInt(data.bathrooms.replace(/[^0-9]/g, '')) || null;
    }

    // Ensure required fields exist
    if (!data.title || !data.price) {
      return null;
    }

    return data;
  }

  getTargetUrls() {
    if (Array.isArray(this.config.targetUrls) && this.config.targetUrls.length > 0) {
      return this.config.targetUrls;
    }

    if (this.config.targetUrl) {
      return [this.config.targetUrl];
    }

    const baseUrl = process.env.TARGET_WEBSITE_SEARCH_URL || 'https://example.com/search';
    return [baseUrl];
  }

  async parsePage(page, url) {
    // Implementation delegated to scrapePage
    return await this.scrapePage(page, url);
  }
}

module.exports = {
  ScraperManager,
  PropertyScraper
};
