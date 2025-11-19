// MongoDB Initialization Script
// This script runs when the MongoDB container starts for the first time

print('Starting MongoDB initialization...');

// Switch to estate_scraper database
db = db.getSiblingDB('estate_scraper');

// Create collections with validation
db.createCollection('properties', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['url', 'scrapedAt', 'source'],
      properties: {
        url: {
          bsonType: 'string',
          description: 'Property URL - required'
        },
        source: {
          bsonType: 'string',
          description: 'Source website - required'
        },
        scrapedAt: {
          bsonType: 'date',
          description: 'Scraping timestamp - required'
        },
        price: {
          bsonType: ['number', 'null'],
          description: 'Property price'
        },
        location: {
          bsonType: ['object', 'null'],
          properties: {
            address: { bsonType: 'string' },
            city: { bsonType: 'string' },
            state: { bsonType: 'string' },
            zipCode: { bsonType: 'string' },
            coordinates: {
              bsonType: 'object',
              properties: {
                lat: { bsonType: 'number' },
                lng: { bsonType: 'number' }
              }
            }
          }
        }
      }
    }
  }
});

db.createCollection('scraping_sessions', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['startedAt', 'status', 'source'],
      properties: {
        startedAt: {
          bsonType: 'date',
          description: 'Session start time - required'
        },
        status: {
          bsonType: 'string',
          enum: ['running', 'completed', 'failed', 'cancelled'],
          description: 'Session status - required'
        },
        source: {
          bsonType: 'string',
          description: 'Source website - required'
        }
      }
    }
  }
});

db.createCollection('analytics', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['type', 'createdAt'],
      properties: {
        type: {
          bsonType: 'string',
          enum: ['price_trend', 'market_analysis', 'location_insight', 'custom'],
          description: 'Analytics type - required'
        },
        createdAt: {
          bsonType: 'date',
          description: 'Creation timestamp - required'
        }
      }
    }
  }
});

// Create indexes for better performance
print('Creating indexes...');

// Properties indexes
db.properties.createIndex({ 'url': 1 }, { unique: true });
db.properties.createIndex({ 'scrapedAt': -1 });
db.properties.createIndex({ 'source': 1 });
db.properties.createIndex({ 'price': 1 });
db.properties.createIndex({ 'location.city': 1 });
db.properties.createIndex({ 'location.coordinates': '2dsphere' });

// Scraping sessions indexes
db.scraping_sessions.createIndex({ 'startedAt': -1 });
db.scraping_sessions.createIndex({ 'status': 1 });
db.scraping_sessions.createIndex({ 'source': 1 });

// Analytics indexes
db.analytics.createIndex({ 'type': 1 });
db.analytics.createIndex({ 'createdAt': -1 });

// Create application user
db.createUser({
  user: 'app_user',
  pwd: 'app_password_123',
  roles: [
    {
      role: 'readWrite',
      db: 'estate_scraper'
    }
  ]
});

print('MongoDB initialization completed successfully!');
print('Created collections: properties, scraping_sessions, analytics');
print('Created indexes for optimal query performance');
print('Created application user: app_user');