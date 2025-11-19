const express = require('express');
const { asyncHandler } = require('../middleware/errorMiddleware');
const analyticsController = require('../controllers/analyticsController');

const router = express.Router();

// GET /api/analytics/overview - Get analytics overview
router.get('/overview', asyncHandler(analyticsController.getAnalyticsOverview));

// GET /api/analytics/trends - Get price trends
router.get('/trends', asyncHandler(analyticsController.getPriceTrends));

// GET /api/analytics/areas - Get area analytics
router.get('/areas', asyncHandler(analyticsController.getAreaAnalytics));

// GET /api/analytics/price-distribution - Get price distribution
router.get('/price-distribution', asyncHandler(analyticsController.getPriceDistribution));

// GET /api/analytics/market-insights - Get market insights
router.get('/market-insights', asyncHandler(analyticsController.getMarketInsights));

// GET /api/analytics/predictions - Get price predictions
router.get('/predictions', asyncHandler(analyticsController.getPricePredictions));

// POST /api/analytics/generate-report - Generate custom report
router.post('/generate-report', asyncHandler(analyticsController.generateReport));

module.exports = router;