const express = require('express');
const { asyncHandler } = require('../middleware/errorMiddleware');
const propertyController = require('../controllers/propertyController');

const router = express.Router();

// GET /api/properties - Get all properties with filtering, sorting, and pagination
router.get('/', asyncHandler(propertyController.getProperties));

// GET /api/properties/search - Search properties
router.get('/search', asyncHandler(propertyController.searchProperties));

// GET /api/properties/stats - Get property statistics
router.get('/stats', asyncHandler(propertyController.getPropertyStats));

// GET /api/properties/:id - Get single property by ID
router.get('/:id', asyncHandler(propertyController.getPropertyById));

// POST /api/properties - Create new property (manual entry)
router.post('/', asyncHandler(propertyController.createProperty));

// PUT /api/properties/:id - Update property
router.put('/:id', asyncHandler(propertyController.updateProperty));

// DELETE /api/properties/:id - Delete property
router.delete('/:id', asyncHandler(propertyController.deleteProperty));

// GET /api/properties/:id/history - Get property price history
router.get('/:id/history', asyncHandler(propertyController.getPropertyHistory));

module.exports = router;