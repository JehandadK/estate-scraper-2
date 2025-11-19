const { Property } = require('../models');
const logger = require('../utils/logger');

// Get all properties with filtering, sorting, and pagination
const getProperties = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      minPrice,
      maxPrice,
      propertyType,
      location,
      bedrooms,
      bathrooms,
      search
    } = req.query;

    // Build filter object
    const filter = {};

    if (minPrice || maxPrice) {
      filter.price = {};
      if (minPrice) filter.price.$gte = parseFloat(minPrice);
      if (maxPrice) filter.price.$lte = parseFloat(maxPrice);
    }

    if (propertyType) filter.propertyType = propertyType;
    if (location) filter.location = { $regex: location, $options: 'i' };
    if (bedrooms) filter.bedrooms = parseInt(bedrooms);
    if (bathrooms) filter.bathrooms = parseInt(bathrooms);

    // Search across multiple fields
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { location: { $regex: search, $options: 'i' } },
        { address: { $regex: search, $options: 'i' } }
      ];
    }

    // Execute query with pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortObj = { [sortBy]: sortOrder === 'desc' ? -1 : 1 };

    const [properties, total] = await Promise.all([
      Property.find(filter)
        .sort(sortObj)
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Property.countDocuments(filter)
    ]);

    const totalPages = Math.ceil(total / parseInt(limit));

    res.json({
      success: true,
      data: {
        properties,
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
    logger.error('Error fetching properties:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch properties',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Search properties with advanced filters
const searchProperties = async (req, res) => {
  try {
    const { q, ...filters } = req.query;

    if (!q) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Search query is required'
        },
        timestamp: new Date().toISOString()
      });
    }

    // Use the same filtering logic as getProperties but with required search
    const modifiedQuery = { ...req.query, search: q };
    req.query = modifiedQuery;

    await getProperties(req, res);
  } catch (error) {
    logger.error('Error searching properties:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Search failed',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get property statistics
const getPropertyStats = async (req, res) => {
  try {
    const stats = await Property.aggregate([
      {
        $group: {
          _id: null,
          totalProperties: { $sum: 1 },
          averagePrice: { $avg: '$price' },
          minPrice: { $min: '$price' },
          maxPrice: { $max: '$price' },
          averageBedrooms: { $avg: '$bedrooms' },
          averageBathrooms: { $avg: '$bathrooms' }
        }
      }
    ]);

    const propertyTypeStats = await Property.aggregate([
      {
        $group: {
          _id: '$propertyType',
          count: { $sum: 1 },
          averagePrice: { $avg: '$price' }
        }
      },
      { $sort: { count: -1 } }
    ]);

    const locationStats = await Property.aggregate([
      {
        $group: {
          _id: '$location',
          count: { $sum: 1 },
          averagePrice: { $avg: '$price' }
        }
      },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);

    res.json({
      success: true,
      data: {
        overall: stats[0] || {},
        byPropertyType: propertyTypeStats,
        byLocation: locationStats,
        lastUpdated: new Date().toISOString()
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching property stats:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch property statistics',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get single property by ID
const getPropertyById = async (req, res) => {
  try {
    const { id } = req.params;

    const property = await Property.findById(id).lean();

    if (!property) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Property not found'
        },
        timestamp: new Date().toISOString()
      });
    }

    res.json({
      success: true,
      data: property,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching property:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch property',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Create new property
const createProperty = async (req, res) => {
  try {
    const property = new Property(req.body);
    await property.save();

    logger.info('Property created:', { propertyId: property._id });

    res.status(201).json({
      success: true,
      data: property,
      message: 'Property created successfully',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error creating property:', error);
    res.status(400).json({
      success: false,
      error: {
        message: 'Failed to create property',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Update property
const updateProperty = async (req, res) => {
  try {
    const { id } = req.params;

    const property = await Property.findByIdAndUpdate(
      id,
      { ...req.body, updatedAt: new Date() },
      { new: true, runValidators: true }
    );

    if (!property) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Property not found'
        },
        timestamp: new Date().toISOString()
      });
    }

    logger.info('Property updated:', { propertyId: property._id });

    res.json({
      success: true,
      data: property,
      message: 'Property updated successfully',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error updating property:', error);
    res.status(400).json({
      success: false,
      error: {
        message: 'Failed to update property',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Delete property
const deleteProperty = async (req, res) => {
  try {
    const { id } = req.params;

    const property = await Property.findByIdAndDelete(id);

    if (!property) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Property not found'
        },
        timestamp: new Date().toISOString()
      });
    }

    logger.info('Property deleted:', { propertyId: property._id });

    res.json({
      success: true,
      message: 'Property deleted successfully',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error deleting property:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to delete property',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

// Get property price history
const getPropertyHistory = async (req, res) => {
  try {
    const { id } = req.params;

    const property = await Property.findById(id, 'priceHistory title address').lean();

    if (!property) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Property not found'
        },
        timestamp: new Date().toISOString()
      });
    }

    res.json({
      success: true,
      data: {
        propertyId: property._id,
        title: property.title,
        address: property.address,
        priceHistory: property.priceHistory || []
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error fetching property history:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to fetch property history',
        details: error.message
      },
      timestamp: new Date().toISOString()
    });
  }
};

module.exports = {
  getProperties,
  searchProperties,
  getPropertyStats,
  getPropertyById,
  createProperty,
  updateProperty,
  deleteProperty,
  getPropertyHistory
};