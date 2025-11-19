const { URL } = require('url');
const { JobConfig, ScrapingSession } = require('../models');
const { createLogger } = require('../utils/logger');
const NiftyParser = require('./parsers/NiftyParser');
const { persistPropertiesFromScrape } = require('./scraper/propertyPersistence');
const {
  PROPERTY_TYPES,
  WEBSITE_TYPES,
  PARSER_TYPES,
  SCRAPING_STATUS
} = require('../../../shared/types');

const logger = createLogger('JOB_MANAGER');

class JobManager {
  constructor() {
    this.defaultJobs = [
      {
        id: 'nifty-land-toda',
        name: 'Nifty Land - Toda City',
        website: WEBSITE_TYPES.NIFTY,
        propertyType: PROPERTY_TYPES.LAND,
        city: 'Toda, Saitama',
        url: 'https://myhome.nifty.com/tochi/saitama/todashi_ct',
        parserType: PARSER_TYPES.SCRAPE_LIST,
        maxPages: 10,
        isDefault: true,
        selectors: {
          listItem: '.bukken_info',
          title: '.bukken_name a',
          price: '.kakaku',
          description: '.bukken_comment',
          details: '.bukken_detail_table',
          nextPage: '.pager .next a'
        }
      },
      {
        id: 'nifty-house-toda',
        name: 'Nifty Houses - Toda City',
        website: WEBSITE_TYPES.NIFTY,
        propertyType: PROPERTY_TYPES.HOUSE_OLD,
        city: 'Toda, Saitama',
        url: 'https://myhome.nifty.com/kodate/saitama/todashi_ct',
        parserType: PARSER_TYPES.SCRAPE_LIST,
        maxPages: 5,
        isDefault: true,
        selectors: {
          listItem: '.bukken_info',
          title: '.bukken_name a',
          price: '.kakaku',
          description: '.bukken_comment',
          details: '.bukken_detail_table',
          nextPage: '.pager .next a'
        }
      },
      {
        id: 'nifty-apartment-toda',
        name: 'Nifty Apartments - Toda City',
        website: WEBSITE_TYPES.NIFTY,
        propertyType: PROPERTY_TYPES.APARTMENT_OLD,
        city: 'Toda, Saitama',
        url: 'https://myhome.nifty.com/mansion/saitama/todashi_ct',
        parserType: PARSER_TYPES.SCRAPE_LIST,
        maxPages: 5,
        isDefault: true,
        selectors: {
          listItem: '.bukken_info',
          title: '.bukken_name a',
          price: '.kakaku',
          description: '.bukken_comment',
          details: '.bukken_detail_table',
          nextPage: '.pager .next a'
        }
      }
    ];
  }

  async initialize() {
    try {
      await this.seedDefaultJobs();
      logger.info('Job Manager initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize Job Manager:', error);
      throw error;
    }
  }

  async seedDefaultJobs() {
    try {
      for (const jobData of this.defaultJobs) {
        const existingJob = await JobConfig.findOne({ id: jobData.id });

        if (!existingJob) {
          const job = new JobConfig(jobData);
          await job.save();
          logger.info(`Created default job: ${jobData.name}`);
        } else {
          logger.debug(`Default job already exists: ${jobData.name}`);
        }
      }
    } catch (error) {
      logger.error('Failed to seed default jobs:', error);
      throw error;
    }
  }

  async getAllJobs() {
    try {
      return await JobConfig.getActiveJobs();
    } catch (error) {
      logger.error('Failed to get all jobs:', error);
      throw error;
    }
  }

  async getDefaultJobs() {
    try {
      return await JobConfig.getDefaultJobs();
    } catch (error) {
      logger.error('Failed to get default jobs:', error);
      throw error;
    }
  }

  async getJobById(jobId) {
    try {
      const job = await JobConfig.findOne({ id: jobId, isActive: true });
      if (!job) {
        throw new Error(`Job not found: ${jobId}`);
      }
      return job;
    } catch (error) {
      logger.error(`Failed to get job ${jobId}:`, error);
      throw error;
    }
  }

  async createJob(jobData) {
    try {
      // Generate unique ID if not provided
      if (!jobData.id) {
        jobData.id = `job-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      }

      if (!jobData.parserType) {
        jobData.parserType = PARSER_TYPES.SCRAPE_LIST;
      }

      if (jobData.maxPages !== undefined && jobData.maxPages !== null) {
        jobData.maxPages = parseInt(jobData.maxPages, 10);
      }

      if (jobData.website === WEBSITE_TYPES.CUSTOM) {
        if (!jobData.customUrl) {
          throw new Error('Custom URL is required when website is set to custom');
        }
        jobData.url = jobData.customUrl.trim();
      }

      // Set URL based on website and parameters
      if (jobData.website === WEBSITE_TYPES.NIFTY && !jobData.url) {
        jobData.url = this.generateNiftyUrl(jobData);
      }

      if (!jobData.url) {
        throw new Error('Job URL could not be determined');
      }

      jobData.url = jobData.url.trim();

      // Set default selectors based on website
      if (jobData.website === WEBSITE_TYPES.NIFTY && !jobData.selectors) {
        jobData.selectors = this.getNiftySelectors();
      }

      delete jobData.customUrl;

      const job = new JobConfig(jobData);
      await job.save();

      logger.info(`Created new job: ${jobData.name} (${jobData.id})`);

      this.queueAutoScrape(job);

      return job;
    } catch (error) {
      logger.error('Failed to create job:', error);
      throw error;
    }
  }

  async updateJob(jobId, updateData) {
    try {
      const job = await JobConfig.findOneAndUpdate(
        { id: jobId },
        updateData,
        { new: true, runValidators: true }
      );

      if (!job) {
        throw new Error(`Job not found: ${jobId}`);
      }

      logger.info(`Updated job: ${job.name} (${jobId})`);
      return job;
    } catch (error) {
      logger.error(`Failed to update job ${jobId}:`, error);
      throw error;
    }
  }

  async deleteJob(jobId) {
    try {
      const job = await JobConfig.findOneAndUpdate(
        { id: jobId },
        { isActive: false },
        { new: true }
      );

      if (!job) {
        throw new Error(`Job not found: ${jobId}`);
      }

      logger.info(`Deleted job: ${job.name} (${jobId})`);
      return job;
    } catch (error) {
      logger.error(`Failed to delete job ${jobId}:`, error);
      throw error;
    }
  }

  async updateJobMetadata(jobId, success, propertiesCount = 0) {
    try {
      const job = await this.getJobById(jobId);
      await job.updateMetadata(success, propertiesCount);

      logger.info(`Updated metadata for job ${jobId}: success=${success}, properties=${propertiesCount}`);
      return job;
    } catch (error) {
      logger.error(`Failed to update job metadata ${jobId}:`, error);
      throw error;
    }
  }

  queueAutoScrape(job) {
    const support = this.detectSupportedJob(job);
    if (!support) {
      logger.debug('Job created without auto-scrape support', {
        jobId: job.id,
        website: job.website,
        parserType: job.parserType
      });
      return null;
    }

    logger.info('Auto-triggering scrape for job', {
      jobId: job.id,
      url: support.url,
      website: job.website,
      targetType: support.targetType
    });

    setImmediate(() => {
      this.runSupportedJob(job, support).catch((error) => {
        logger.error('Auto scrape failed', {
          jobId: job.id,
          error: error.message
        });
      });
    });

    return support;
  }

  detectSupportedJob(job) {
    if (!job) {
      return null;
    }

    const niftySupport = this.isNiftyListJob(job);
    if (niftySupport) {
      return niftySupport;
    }

    return null;
  }

  async runSupportedJob(job, support) {
    switch (support.type) {
      case 'nifty':
        await this.runNiftyJob(job, support);
        break;
      default:
        logger.warn('No handler implemented for supported job type', {
          jobId: job.id,
          jobType: support.type
        });
    }
  }

  isNiftyListJob(job) {
    if (!job || job.website !== WEBSITE_TYPES.NIFTY) {
      return null;
    }

    if (!job.url) {
      return null;
    }

    if (![PARSER_TYPES.SCRAPE_LIST, PARSER_TYPES.SCRAPE_ALL].includes(job.parserType)) {
      return null;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(job.url);
    } catch (error) {
      return null;
    }

    if (parsedUrl.hostname !== 'myhome.nifty.com') {
      return null;
    }

    const path = parsedUrl.pathname.toLowerCase();

    const pathPatterns = {
      [PROPERTY_TYPES.LAND]: /^\/tochi\//,
      [PROPERTY_TYPES.HOUSE_NEW]: /^\/shinchiku\/kodate\//,
      [PROPERTY_TYPES.HOUSE_OLD]: /^\/kodate\//,
      [PROPERTY_TYPES.APARTMENT_NEW]: /^\/shinchiku\/mansion\//,
      [PROPERTY_TYPES.APARTMENT_OLD]: /^\/mansion\//
    };

    const expectedPattern = pathPatterns[job.propertyType];
    if (!expectedPattern || !expectedPattern.test(path)) {
      return null;
    }

    return {
      type: 'nifty',
      targetType: job.parserType === PARSER_TYPES.SCRAPE_ALL ? 'list_with_details' : 'list',
      url: parsedUrl.toString()
    };
  }

  async runNiftyJob(job, support) {
    const session = new ScrapingSession({
      jobId: job.id,
      source: job.website,
      targetUrl: support.url,
      targets: [support.url],
      status: SCRAPING_STATUS.QUEUED,
      triggeredBy: 'job_create',
      targetType: support.targetType,
      configuration: {
        parserType: job.parserType,
        propertyType: job.propertyType,
        maxPages: this.resolveMaxPages(job.maxPages),
        selectors: job.selectors,
        city: job.city,
        url: support.url
      }
    });

    try {
      await session.save();
    } catch (saveError) {
      logger.error('Session save validation failed', {
        jobId: job.id,
        error: saveError.message,
        validationErrors: saveError.errors ? Object.fromEntries(Object.entries(saveError.errors).map(([key, val]) => [key, val.message])) : undefined,
        sessionData: JSON.stringify(session.toObject(), null, 2)
      });
      throw saveError;
    }

    session.status = SCRAPING_STATUS.RUNNING;
    session.startedAt = new Date();
    await session.save();

    const parserConfig = {
      selectors: job.selectors || {},
      headless: true
    };

    const parser = new NiftyParser(parserConfig);

    try {
      const maxPages = this.resolveMaxPages(job.maxPages);
      const shouldIncludeDetails = support.targetType === 'list_with_details';

      const rawResults = shouldIncludeDetails
        ? await parser.scrapeWithDetails(support.url, maxPages)
        : await parser.scrapeListPage(support.url, maxPages);

      const properties = Array.isArray(rawResults) ? rawResults : [];

      const persistenceSummary = await persistPropertiesFromScrape(properties, {
        sessionId: session._id,
        jobId: job.id,
        source: job.website,
        propertyType: job.propertyType,
        city: job.city,
        selectors: job.selectors,
        scrapedAt: new Date()
      });

      session.results = session.results || {};
      session.results.propertiesFound = properties.length;
      session.results.propertiesProcessed = persistenceSummary.total;
      session.results.propertiesSkipped = persistenceSummary.unchanged;
      session.results.newProperties = persistenceSummary.created;
      session.results.updatedProperties = persistenceSummary.updated;
      session.results.errors = persistenceSummary.failed;

      session.updateProgress(persistenceSummary.total, properties.length);
      session.status = SCRAPING_STATUS.COMPLETED;
      session.completedAt = new Date();
      session.duration = session.completedAt - session.startedAt;
      await session.save();

      await job.updateMetadata(true, persistenceSummary.total);

      logger.info('Auto scrape completed', {
        jobId: job.id,
        sessionId: session.sessionId,
        total: persistenceSummary.total,
        created: persistenceSummary.created,
        updated: persistenceSummary.updated
      });
    } catch (error) {
      session.status = SCRAPING_STATUS.FAILED;
      session.completedAt = new Date();
      session.duration = session.completedAt - (session.startedAt || session.createdAt);
      try {
        session.addError('other', error.message, {
          stack: error.stack,
          errors: error.errors ? Object.keys(error.errors) : undefined
        });
      } catch (addError) {
        logger.warn('Failed to record session error details', {
          jobId: job.id,
          error: addError.message
        });
      }
      await session.save().catch(() => {});

      await job.updateMetadata(false, 0).catch(() => {});

      logger.error('Auto scrape failed', {
        jobId: job.id,
        sessionId: session.sessionId,
        error: error.message,
        validation: error.errors ? Object.fromEntries(Object.entries(error.errors).map(([key, val]) => [key, val.message])) : undefined
      });
      throw error;
    } finally {
      try {
        await parser.stop();
      } catch (stopError) {
        logger.warn('Failed to stop Nifty parser cleanly', {
          jobId: job.id,
          error: stopError.message
        });
      }
    }
  }

  resolveMaxPages(value) {
    if (!value || value <= 0) {
      return 10;
    }
    return Math.min(value, 50);
  }

  generateNiftyUrl(jobData) {
    const { propertyType, city } = jobData;

    const baseUrls = {
      [PROPERTY_TYPES.LAND]: 'https://myhome.nifty.com/tochi',
      [PROPERTY_TYPES.HOUSE_NEW]: 'https://myhome.nifty.com/shinchiku/kodate',
      [PROPERTY_TYPES.HOUSE_OLD]: 'https://myhome.nifty.com/kodate',
      [PROPERTY_TYPES.APARTMENT_NEW]: 'https://myhome.nifty.com/shinchiku/mansion',
      [PROPERTY_TYPES.APARTMENT_OLD]: 'https://myhome.nifty.com/mansion'
    };

    const baseUrl = baseUrls[propertyType];
    if (!baseUrl) {
      throw new Error(`Invalid property type: ${propertyType}`);
    }

    // For Toda, Saitama
    if (city && city.toLowerCase().includes('toda')) {
      return `${baseUrl}/saitama/todashi_ct`;
    }

    // Default to general Saitama
    return `${baseUrl}/saitama`;
  }

  getNiftySelectors() {
    return {
      listItem: '.bukken_info',
      title: '.bukken_name a',
      price: '.kakaku',
      description: '.bukken_comment',
      details: '.bukken_detail_table',
      nextPage: '.pager .next a'
    };
  }

  getWebsiteConfig(website) {
    const configs = {
      nifty: {
        name: 'Nifty Real Estate',
        baseUrl: 'https://myhome.nifty.com',
        selectors: this.getNiftySelectors(),
        rateLimit: {
          requests: 10,
          per: 'minute'
        },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    };

    return configs[website] || null;
  }

  validateJobData(jobData) {
    const required = ['name', 'website', 'propertyType', 'parserType'];
    const missing = required.filter(field => !jobData[field]);

    if (missing.length > 0) {
      throw new Error(`Missing required fields: ${missing.join(', ')}`);
    }

    const validWebsites = Object.values(WEBSITE_TYPES);
    if (!validWebsites.includes(jobData.website)) {
      throw new Error(`Invalid website: ${jobData.website}`);
    }

    const validPropertyTypes = Object.values(PROPERTY_TYPES);
    if (!validPropertyTypes.includes(jobData.propertyType)) {
      throw new Error(`Invalid property type: ${jobData.propertyType}. Expected one of ${validPropertyTypes.join(', ')}`);
    }

    const validParserTypes = Object.values(PARSER_TYPES);
    if (!validParserTypes.includes(jobData.parserType)) {
      throw new Error(`Invalid parser type: ${jobData.parserType}`);
    }

    if (jobData.website === WEBSITE_TYPES.CUSTOM && !jobData.customUrl && !jobData.url) {
      throw new Error('Custom jobs must include a URL');
    }

    return true;
  }
}

// Export singleton instance
const jobManager = new JobManager();

module.exports = {
  JobManager,
  jobManager
};
