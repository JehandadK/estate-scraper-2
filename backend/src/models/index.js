// Central model exports for the estate scraper application
// This file serves as the main entry point for all database models

const Property = require('./Property');
const ScrapingSession = require('./ScrapingSession');
const Analytics = require('./Analytics');
const JobConfig = require('./JobConfig');

// Export all models
module.exports = {
  Property,
  ScrapingSession,
  Analytics,
  JobConfig
};