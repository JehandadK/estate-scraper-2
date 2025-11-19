const { Property } = require('../../models');
const { createLogger } = require('../../utils/logger');

const logger = createLogger('SCRAPER_PERSISTENCE');

async function persistPropertiesFromScrape(properties = [], context = {}) {
  const summary = {
    total: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    failed: 0
  };

  if (!Array.isArray(properties) || properties.length === 0) {
    return summary;
  }

  for (const item of properties) {
    summary.total += 1;

    try {
      const result = await Property.upsertFromScraper(item, context);

      if (result.status === 'created') {
        summary.created += 1;
      } else if (result.status === 'updated') {
        summary.updated += 1;
      } else {
        summary.unchanged += 1;
      }
    } catch (error) {
      summary.failed += 1;
      logger.error('Failed to persist scraped property', {
        error: error.message,
        url: item?.url,
        externalId: item?.externalId || item?.id
      });
    }
  }

  return summary;
}

module.exports = {
  persistPropertiesFromScrape
};
