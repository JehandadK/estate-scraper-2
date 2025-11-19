const { Property, Analytics } = require('../models');
const logger = require('../utils/logger');

// Get analytics overview
const getAnalyticsOverview = async (req, res) => {
  try {
    const [
      totalProperties,
      avgPrice,
      priceRange,
      recentCount,
      propertyTypes
    ] = await Promise.all([
      Property.countDocuments(),
      Property.aggregate([
        { $group: { _id: null, avgPrice: { $avg: '$price' } } }
      ]),
      Property.aggregate([
        {
          $group: {
            _id: null,
            minPrice: { $min: '$price' },
            maxPrice: { $max: '$price' }
          }
        }
      ]),
      Property.countDocuments({
        createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
      }),
      Property.aggregate([
        { $group: { _id: '$propertyType', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ])
    ]);

    const overview = {
      totalProperties,
      averagePrice: avgPrice[0]?.avgPrice || 0,
      priceRange: priceRange[0] || { minPrice: 0, maxPrice: 0 },
      recentProperties: recentCount,
      propertyTypeDistribution: propertyTypes,
      lastUpdated: new Date().toISOString()
    };

    res.json({
      success: true,
      data: overview,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching analytics overview:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch analytics overview',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get price trends
const getPriceTrends = async (req, res) => {
  try {
    const { period = '30d', groupBy = 'day' } = req.query;

    let dateRange;
    let groupFormat;

    switch (period) {
      case '7d':
        dateRange = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        groupFormat = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };
        break;
      case '30d':
        dateRange = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        groupFormat = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };
        break;
      case '90d':
        dateRange = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
        groupFormat = { $dateToString: { format: '%Y-%W', date: '$createdAt' } };
        break;
      case '1y':
        dateRange = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
        groupFormat = { $dateToString: { format: '%Y-%m', date: '$createdAt' } };
        break;
      default:
        dateRange = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        groupFormat = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } };
    }

    const trends = await Property.aggregate([
      { $match: { createdAt: { $gte: dateRange } } },
      {
        $group: {
          _id: groupFormat,
          averagePrice: { $avg: '$price' },
          minPrice: { $min: '$price' },
          maxPrice: { $max: '$price' },
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]);

    res.json({
      success: true,
      data: {
        period,
        groupBy,
        trends
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching price trends:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch price trends',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get area analytics
const getAreaAnalytics = async (req, res) => {
  try {
    const { limit = 20 } = req.query;

    const areaStats = await Property.aggregate([
      {
        $group: {
          _id: '$location',
          count: { $sum: 1 },
          averagePrice: { $avg: '$price' },
          minPrice: { $min: '$price' },
          maxPrice: { $max: '$price' },
          averageBedrooms: { $avg: '$bedrooms' },
          averageBathrooms: { $avg: '$bathrooms' }
        }
      },
      { $sort: { count: -1 } },
      { $limit: parseInt(limit) }
    ]);

    res.json({
      success: true,
      data: {
        areas: areaStats,
        totalAreas: areaStats.length
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching area analytics:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch area analytics',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get price distribution
const getPriceDistribution = async (req, res) => {
  try {
    const { buckets = 10 } = req.query;

    // Get price range
    const priceRange = await Property.aggregate([
      {
        $group: {
          _id: null,
          minPrice: { $min: '$price' },
          maxPrice: { $max: '$price' }
        }
      }
    ]);

    if (!priceRange[0]) {
      return res.json({
        success: true,
        data: { distribution: [], buckets: [] },
        timestamp: new Date().toISOString()
      });
    }

    const { minPrice, maxPrice } = priceRange[0];
    const bucketSize = (maxPrice - minPrice) / parseInt(buckets);
    const bucketRanges = [];

    // Create bucket ranges
    for (let i = 0; i < parseInt(buckets); i++) {
      const bucketMin = minPrice + (i * bucketSize);
      const bucketMax = i === parseInt(buckets) - 1 ? maxPrice : bucketMin + bucketSize;
      bucketRanges.push({
        min: Math.round(bucketMin),
        max: Math.round(bucketMax),
        range: `${Math.round(bucketMin)} - ${Math.round(bucketMax)}`
      });
    }

    // Get distribution
    const distribution = await Property.aggregate([
      {
        $bucket: {
          groupBy: '$price',
          boundaries: bucketRanges.map(b => b.min).concat([maxPrice]),
          default: 'Other',
          output: {
            count: { $sum: 1 },
            avgPrice: { $avg: '$price' }
          }
        }
      }
    ]);

    res.json({
      success: true,
      data: {
        distribution,
        buckets: bucketRanges,
        priceRange: { minPrice, maxPrice }
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching price distribution:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch price distribution',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get market insights
const getMarketInsights = async (req, res) => {
  try {
    // Calculate various market insights
    const insights = await Promise.all([
      // Price changes over time
      Property.aggregate([
        { $match: { priceHistory: { $exists: true, $ne: [] } } },
        {
          $project: {
            currentPrice: '$price',
            firstPrice: { $arrayElemAt: ['$priceHistory.price', 0] },
            priceChange: {
              $subtract: ['$price', { $arrayElemAt: ['$priceHistory.price', 0] }]
            }
          }
        },
        {
          $group: {
            _id: null,
            avgPriceChange: { $avg: '$priceChange' },
            totalWithHistory: { $sum: 1 }
          }
        }
      ]),

      // Most common features
      Property.aggregate([
        {
          $group: {
            _id: { bedrooms: '$bedrooms', bathrooms: '$bathrooms' },
            count: { $sum: 1 },
            avgPrice: { $avg: '$price' }
          }
        },
        { $sort: { count: -1 } },
        { $limit: 5 }
      ]),

      // Time on market (if available)
      Property.aggregate([
        {
          $project: {
            daysOnMarket: {
              $dateDiff: {
                startDate: '$createdAt',
                endDate: new Date(),
                unit: 'day'
              }
            }
          }
        },
        {
          $group: {
            _id: null,
            avgDaysOnMarket: { $avg: '$daysOnMarket' }
          }
        }
      ])
    ]);

    const marketInsights = {
      priceChanges: insights[0][0] || { avgPriceChange: 0, totalWithHistory: 0 },
      popularConfigurations: insights[1],
      marketActivity: insights[2][0] || { avgDaysOnMarket: 0 },
      lastUpdated: new Date().toISOString()
    };

    res.json({
      success: true,
      data: marketInsights,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching market insights:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch market insights',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get price predictions (placeholder for ML model)
const getPricePredictions = async (req, res) => {
  try {
    // This would typically integrate with a machine learning model
    // For now, return a placeholder response
    const predictions = {
      nextMonth: {
        trend: 'stable',
        confidence: 0.75,
        predictedChange: 0.02
      },
      nextQuarter: {
        trend: 'increasing',
        confidence: 0.65,
        predictedChange: 0.05
      },
      disclaimer: 'Predictions are based on historical data and should not be used as financial advice',
      lastModelUpdate: new Date().toISOString()
    };

    res.json({
      success: true,
      data: predictions,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching price predictions:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch price predictions',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Generate custom report
const generateReport = async (req, res) => {
  try {
    const {
      reportType = 'summary',
      dateRange,
      filters = {},
      includeCharts = true
    } = req.body;

    // Build query based on filters and date range
    let query = {};
    if (dateRange?.start && dateRange?.end) {
      query.createdAt = {
        $gte: new Date(dateRange.start),
        $lte: new Date(dateRange.end)
      };
    }

    // Apply additional filters
    Object.keys(filters).forEach(key => {
      if (filters[key] !== null && filters[key] !== undefined) {
        query[key] = filters[key];
      }
    });

    // Generate report data based on type
    let reportData = {};

    switch (reportType) {
      case 'summary':
        reportData = await generateSummaryReport(query);
        break;
      case 'detailed':
        reportData = await generateDetailedReport(query);
        break;
      case 'trends':
        reportData = await generateTrendsReport(query);
        break;
      default:
        reportData = await generateSummaryReport(query);
    }

    // Save report to Analytics collection
    const report = new Analytics({
      type: 'report',
      reportType,
      data: reportData,
      filters: query,
      generatedAt: new Date()
    });
    await report.save();

    res.json({
      success: true,
      data: {
        reportId: report._id,
        reportType,
        ...reportData
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error generating report:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to generate report',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Helper functions for report generation
async function generateSummaryReport(query) {
  const [total, avgPrice, distribution] = await Promise.all([
    Property.countDocuments(query),
    Property.aggregate([
      { $match: query },
      { $group: { _id: null, avgPrice: { $avg: '$price' } } }
    ]),
    Property.aggregate([
      { $match: query },
      { $group: { _id: '$propertyType', count: { $sum: 1 } } }
    ])
  ]);

  return {
    totalProperties: total,
    averagePrice: avgPrice[0]?.avgPrice || 0,
    propertyTypeDistribution: distribution
  };
}

async function generateDetailedReport(query) {
  // More comprehensive analysis
  const summaryData = await generateSummaryReport(query);

  const areaAnalysis = await Property.aggregate([
    { $match: query },
    {
      $group: {
        _id: '$location',
        count: { $sum: 1 },
        avgPrice: { $avg: '$price' }
      }
    },
    { $sort: { count: -1 } }
  ]);

  return {
    ...summaryData,
    areaAnalysis
  };
}

async function generateTrendsReport(query) {
  const trends = await Property.aggregate([
    { $match: query },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
        count: { $sum: 1 },
        avgPrice: { $avg: '$price' }
      }
    },
    { $sort: { _id: 1 } }
  ]);

  return { trends };
}

module.exports = {
  getAnalyticsOverview,
  getPriceTrends,
  getAreaAnalytics,
  getPriceDistribution,
  getMarketInsights,
  getPricePredictions,
  generateReport
};