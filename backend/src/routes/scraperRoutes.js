const express = require('express');
const { asyncHandler } = require('../middleware/errorMiddleware');
const scraperController = require('../controllers/scraperController');

const router = express.Router();

// GET /api/scraper/status - Get scraper status
router.get('/status', asyncHandler(scraperController.getScraperStatus));

// POST /api/scraper/start - Start scraping manually
router.post('/start', asyncHandler(scraperController.startScraping));

// POST /api/scraper/start-job - Start job by identifier
router.post('/start-job', asyncHandler(scraperController.startJobById));

// POST /api/scraper/stop - Stop scraping
router.post('/stop', asyncHandler(scraperController.stopScraping));

// GET /api/scraper/sessions - Get scraping sessions
router.get('/sessions', asyncHandler(scraperController.getScrapingSessions));

// GET /api/scraper/sessions/:id - Get specific scraping session
router.get('/sessions/:id', asyncHandler(scraperController.getScrapingSession));

// GET /api/scraper/logs - Get scraper logs
router.get('/logs', asyncHandler(scraperController.getScraperLogs));

// POST /api/scraper/test - Test scraper configuration
router.post('/test', asyncHandler(scraperController.testScraper));

// Dashboard-specific endpoints
// POST /api/scraper/create-job - Create new scraping job
router.post('/create-job', asyncHandler(scraperController.createJob));

// GET /api/scraper/jobs - Get all jobs
router.get('/jobs', asyncHandler(scraperController.getJobs));

// GET /api/scraper/jobs/default - Get default jobs
router.get('/jobs/default', asyncHandler(scraperController.getDefaultJobs));

// POST /api/scraper/start-defaults - Start all default jobs
router.post('/start-defaults', asyncHandler(scraperController.startDefaultJobs));

// POST /api/scraper/stop-all - Stop all running jobs
router.post('/stop-all', asyncHandler(scraperController.stopAllJobs));

// PUT /api/scraper/jobs/:id - Update job
router.put('/jobs/:id', asyncHandler(scraperController.updateJob));

// DELETE /api/scraper/jobs/:id - Delete job
router.delete('/jobs/:id', asyncHandler(scraperController.deleteJob));

module.exports = router;
