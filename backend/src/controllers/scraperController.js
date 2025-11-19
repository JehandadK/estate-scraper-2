const { ScrapingSession } = require('../models');
const logger = require('../utils/logger');
const { getScraperManager } = require('../services/scraper');
const { jobManager } = require('../services/jobManager');

// Get scraper status
const getScraperStatus = async (req, res) => {
  try {
    let status = {
      isRunning: false,
      lastRun: null,
      nextScheduledRun: null,
      totalSessions: 0,
      activeWorkers: 0
    };

    // Try to get real status from scraper manager
    try {
      const scraperManager = getScraperManager();
      status = await scraperManager.getStatus();

      // Add session stats
      const sessionStats = await scraperManager.getSessionStats();
      if (sessionStats) {
        status.sessionStats = sessionStats;
      }
    } catch (error) {
      logger.warn('Scraper manager not available, using basic status', error.message);
    }

    // Get basic stats from database
    const totalSessions = await ScrapingSession.countDocuments();
    const lastSession = await ScrapingSession.findOne({}, {}, { sort: { createdAt: -1 } }).lean();

    status.totalSessions = totalSessions;
    if (lastSession) {
      status.lastRun = lastSession.createdAt;
    }

    res.json({
      success: true,
      data: status,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching scraper status:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch scraper status',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Start scraping manually
const startScraping = async (req, res) => {
  try {
    const { targets = [], options = {} } = req.body;

    let targetUrl = options.url;
    if (!targetUrl && Array.isArray(targets) && targets.length > 0) {
      targetUrl = targets[0];
    }

    if (!targetUrl) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'A target URL is required to start scraping'
        },
        timestamp: new Date().toISOString()
      });
    }

    const source = options.source || options.website || 'manual';

    const resolvedTargets = Array.isArray(targets) && targets.length > 0
      ? targets
      : [targetUrl];

    let scraperManager;
    try {
      scraperManager = getScraperManager();
    } catch (error) {
      return res.status(503).json({
        success: false,
        error: {
          message: 'Scraper service not available',
          details: error.message
        },
        timestamp: new Date().toISOString()
      });
    }

    // Create new scraping session
    const session = new ScrapingSession({
      status: 'queued',
      source,
      targetUrl,
      jobId: options.jobId || null,
      triggeredBy: options.triggeredBy || 'manual',
      targetType: options.targetType || 'list',
      targets: resolvedTargets,
      configuration: {
        parserType: options.parserType,
        propertyType: options.propertyType,
        maxPages: options.maxPages,
        selectors: options.selectors,
        headers: options.headers,
        filters: options.filters,
        url: targetUrl,
        source
      }
    });
    session.updateProgress(0, 0);
    await session.save();

    // Start scraping with scraperManager
    const result = await scraperManager.startScraping(session._id, resolvedTargets, {
      ...options,
      url: targetUrl,
      source,
      jobId: options.jobId || null
    });

    logger.info('Manual scraping started:', { sessionId: session._id });

    res.json({
      success: true,
      data: {
        sessionId: session._id,
        status: result.queued ? 'queued' : 'running',
        queued: result.queued || false,
        queuePosition: result.position || null,
        message: result.queued ? 'Scraping queued successfully' : 'Scraping started successfully'
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error starting scraping:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to start scraping',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Stop scraping
const stopScraping = async (req, res) => {
  try {
    const { sessionId } = req.body;

    let scraperManager;
    try {
      scraperManager = getScraperManager();
    } catch (error) {
      return res.status(503).json({
        success: false,
        error: {
          message: 'Scraper service not available',
          details: error.message
        },
        timestamp: new Date().toISOString()
      });
    }

    // Stop scraping with scraperManager
    await scraperManager.stopScraping(sessionId);

    logger.info('Scraping stopped manually');

    res.json({
      success: true,
      message: 'Scraping stopped successfully',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error stopping scraping:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to stop scraping',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get scraping sessions
const getScrapingSessions = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      status,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    const filter = {};
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortObj = { [sortBy]: sortOrder === 'desc' ? -1 : 1 };

    const [sessions, total] = await Promise.all([
      ScrapingSession.find(filter)
        .sort(sortObj)
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      ScrapingSession.countDocuments(filter)
    ]);

    const totalPages = Math.ceil(total / parseInt(limit));

    res.json({
      success: true,
      data: {
        sessions,
        pagination: {
          currentPage: parseInt(page),
          totalPages,
          totalItems: total,
          itemsPerPage: parseInt(limit),
          hasNext: parseInt(page) < totalPages,
          hasPrev: parseInt(page) > 1
        }
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching scraping sessions:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch scraping sessions',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get specific scraping session
const getScrapingSession = async (req, res) => {
  try {
    const { id } = req.params;

    const session = await ScrapingSession.findById(id).lean();

    if (!session) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Scraping session not found'
        },
        timestamp: new Date().toISOString()
      });
    }

    res.json({
      success: true,
      data: session,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching scraping session:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch scraping session',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get scraper logs
const getScraperLogs = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 50,
      level,
      sessionId,
      startDate,
      endDate
    } = req.query;

    // For now, return a placeholder response
    // TODO: Implement proper log aggregation from logger
    const logs = [];

    res.json({
      success: true,
      data: {
        logs,
        pagination: {
          currentPage: parseInt(page),
          totalPages: 1,
          totalItems: 0,
          itemsPerPage: parseInt(limit)
        }
      },
      message: 'Log aggregation not yet implemented',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching scraper logs:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch scraper logs',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Test scraper configuration
const testScraper = async (req, res) => {
  try {
    const { url, selectors = {} } = req.body;

    if (!url) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'URL is required for testing'
        },
        timestamp: new Date().toISOString()
      });
    }

    // TODO: Implement scraper test functionality
    // For now, return success response
    const testResult = {
      url,
      selectors,
      status: 'success',
      message: 'Scraper test not yet implemented',
      testData: null
    };

    logger.info('Scraper test requested:', { url, selectors });

    res.json({
      success: true,
      data: testResult,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error testing scraper:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to test scraper',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Dashboard API methods

// Create new scraping job
const createJob = async (req, res) => {
  try {
    const jobData = req.body;

    // Validate job data
    jobManager.validateJobData(jobData);

    const job = await jobManager.createJob(jobData);
    const autoSupport = jobManager.detectSupportedJob(job);

    logger.info(`Created new job: ${job.name} (${job.id})`, {
      autoTriggered: Boolean(autoSupport)
    });

    res.json({
      success: true,
      data: job,
      meta: {
        autoTriggered: Boolean(autoSupport)
      },
      message: Boolean(autoSupport)
        ? 'Job created successfully; matching scraper kicked off automatically.'
        : 'Job created successfully.',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error creating job:', error);
    res.status(400).json({
      success: false,
      error: {
        message: 'Failed to create job',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Start job by ID using built-in scrapers
const startJobById = async (req, res) => {
  try {
    const { jobId } = req.body;

    if (!jobId) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'jobId is required'
        },
        timestamp: new Date().toISOString()
      });
    }

    const job = await jobManager.getJobById(jobId);

    const support = jobManager.queueAutoScrape(job);

    res.json({
      success: true,
      data: {
        jobId: job.id,
        autoTriggered: Boolean(support),
        support
      },
      message: support
        ? 'Job queued for scraping.'
        : 'Job saved but no matching scraper is registered for this URL. Configure a manual run.',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error starting job by id:', error);
    res.status(400).json({
      success: false,
      error: {
        message: 'Failed to start job',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get all jobs
const getJobs = async (req, res) => {
  try {
    const jobs = await jobManager.getAllJobs();

    res.json({
      success: true,
      data: jobs,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching jobs:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch jobs',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get default jobs
const getDefaultJobs = async (req, res) => {
  try {
    const jobs = await jobManager.getDefaultJobs();

    res.json({
      success: true,
      data: jobs,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching default jobs:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch default jobs',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Start all default jobs
const startDefaultJobs = async (req, res) => {
  try {
    const defaultJobs = await jobManager.getDefaultJobs();
    const results = [];

    for (const job of defaultJobs) {
      try {
        const support = jobManager.queueAutoScrape(job);

        if (!support) {
          results.push({
            jobId: job.id,
            status: 'skipped',
            reason: 'No compatible parser registered for this URL/pattern.'
          });
          continue;
        }

        results.push({
          jobId: job.id,
          status: 'queued'
        });

        logger.info(`Queued job via dashboard: ${job.name} (${job.id})`);
      } catch (error) {
        logger.error(`Failed to start job ${job.id}:`, error);
        results.push({
          jobId: job.id,
          status: 'failed',
          error: error.message
        });
      }
    }

    const queued = results.filter(r => r.status === 'queued').length;

    res.json({
      success: true,
      data: {
        jobsStarted: queued,
        totalJobs: defaultJobs.length,
        results
      },
      message: queued > 0
        ? `Queued ${queued} default jobs`
        : 'No default jobs were queued',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error starting default jobs:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to start default jobs',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Stop all running jobs
const stopAllJobs = async (req, res) => {
  try {
    const activeSessions = await ScrapingSession.find({
      status: { $in: ['running', 'queued'] }
    });

    let stopped = 0;

    for (const session of activeSessions) {
      try {
        session.status = 'stopped';
        session.endedAt = new Date();
        await session.save();
        stopped++;
      } catch (error) {
        logger.error(`Failed to stop session ${session._id}:`, error);
      }
    }

    logger.info(`Stopped ${stopped} running sessions`);

    res.json({
      success: true,
      data: {
        jobsStopped: stopped,
        totalSessions: activeSessions.length
      },
      message: `Stopped ${stopped} jobs`,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error stopping all jobs:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to stop all jobs',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Update job
const updateJob = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const job = await jobManager.updateJob(id, updateData);

    logger.info(`Updated job: ${job.name} (${id})`);

    res.json({
      success: true,
      data: job,
      message: 'Job updated successfully',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(`Error updating job ${req.params.id}:`, error);
    res.status(400).json({
      success: false,
      error: {
        message: 'Failed to update job',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Delete job
const deleteJob = async (req, res) => {
  try {
    const { id } = req.params;

    const job = await jobManager.deleteJob(id);

    logger.info(`Deleted job: ${job.name} (${id})`);

    res.json({
      success: true,
      data: job,
      message: 'Job deleted successfully',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error(`Error deleting job ${req.params.id}:`, error);
    res.status(400).json({
      success: false,
      error: {
        message: 'Failed to delete job',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

module.exports = {
  getScraperStatus,
  startScraping,
  stopScraping,
  getScrapingSessions,
  getScrapingSession,
  getScraperLogs,
  testScraper,
  // Dashboard API methods
  createJob,
  startJobById,
  getJobs,
  getDefaultJobs,
  startDefaultJobs,
  stopAllJobs,
  updateJob,
  deleteJob
};
