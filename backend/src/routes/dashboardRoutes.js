const express = require('express');
const path = require('path');
const { createLogger } = require('../utils/logger');

const router = express.Router();
const logger = createLogger('DASHBOARD');

// Serve static files for dashboard
router.use('/css', express.static(path.join(__dirname, '../dashboard/public/css')));
router.use('/js', express.static(path.join(__dirname, '../dashboard/public/js')));

// Main dashboard route
router.get('/', (req, res) => {
    try {
        const dashboardPath = path.join(__dirname, '../dashboard/views/index.html');
        res.sendFile(dashboardPath);
        logger.info('Dashboard served successfully');
    } catch (error) {
        logger.error('Failed to serve dashboard:', error);
        res.status(500).json({ error: 'Failed to load dashboard' });
    }
});

// Dashboard API routes
router.get('/stats', async (req, res) => {
    try {
        const Property = require('../models/Property');
        const ScrapingSession = require('../models/ScrapingSession');

        // Get total properties
        const totalProperties = await Property.countDocuments();

        // Get session stats
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const [activeSessions, completedSessions, failedSessions] = await Promise.all([
            ScrapingSession.countDocuments({ status: { $in: ['running', 'queued'] } }),
            ScrapingSession.countDocuments({
                status: 'completed',
                updatedAt: { $gte: today }
            }),
            ScrapingSession.countDocuments({
                status: 'failed',
                updatedAt: { $gte: today }
            })
        ]);

        res.json({
            totalProperties,
            activeSessions,
            completedSessions,
            failedSessions
        });

        logger.info('Dashboard stats retrieved successfully', {
            totalProperties,
            activeSessions,
            completedSessions,
            failedSessions
        });
    } catch (error) {
        logger.error('Failed to get dashboard stats:', error);
        res.status(500).json({
            error: 'Failed to retrieve dashboard stats',
            totalProperties: 0,
            activeSessions: 0,
            completedSessions: 0,
            failedSessions: 0
        });
    }
});

// Health check endpoint for dashboard
router.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        service: 'dashboard'
    });
});

module.exports = router;