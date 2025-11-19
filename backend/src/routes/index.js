const express = require('express');
const { healthCheck, getStats } = require('../config/database');
const propertyRoutes = require('./propertyRoutes');
const scraperRoutes = require('./scraperRoutes');
const analyticsRoutes = require('./analyticsRoutes');
const dashboardRoutes = require('./dashboardRoutes');

const router = express.Router();

// Database health check endpoint
router.get('/health/db', async (req, res) => {
  try {
    const health = await healthCheck();
    res.json({
      success: true,
      data: health,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        message: 'Database health check failed',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
});

// Database stats endpoint
router.get('/stats/db', async (req, res) => {
  try {
    const stats = getStats();
    res.json({
      success: true,
      data: stats,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to get database stats',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
});

// API info endpoint
router.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Estate Scraper API',
    version: '1.0.0',
    endpoints: {
      properties: '/api/properties',
      scraper: '/api/scraper',
      analytics: '/api/analytics',
      dashboard: '/api/dashboard',
      health: {
        db: '/api/health/db',
        app: '/health'
      },
      stats: {
        db: '/api/stats/db'
      }
    },
    timestamp: new Date().toISOString()
  });
});

// Mount route modules
router.use('/properties', propertyRoutes);
router.use('/scraper', scraperRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/dashboard', dashboardRoutes);

module.exports = router;