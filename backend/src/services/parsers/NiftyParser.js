const ScraperBase = require('../scraper/ScraperBase');
const { createLogger } = require('../../utils/logger');

const logger = createLogger('NIFTY_PARSER');

class NiftyParser extends ScraperBase {
  constructor(options = {}) {
    super(options);
    this.name = 'NiftyParser';
    this.website = 'nifty';
    this.baseUrl = 'https://myhome.nifty.com';

    // Default selectors for Nifty.com
    this.selectors = {
      listItem: '.bukken_info',
      title: '.bukken_name a',
      price: '.kakaku',
      description: '.bukken_comment',
      details: '.bukken_detail_table',
      nextPage: '.pager .next a',
      propertyId: '.bukken_info',
      location: '.bukken_address',
      area: '.menseki',
      buildingType: '.kouzou',
      age: '.nensu',
      transportation: '.koutuu',
      ...options.selectors
    };

    // Rate limiting for Nifty.com
    this.rateLimit = {
      requests: 10,
      per: 'minute',
      delay: 3000 // 3 seconds between requests
    };
  }

  async setupBrowser() {
    await this.initBrowser();
    this.page = await this.createPage();

    // Set Japanese locale
    await this.page.setExtraHTTPHeaders({
      'Accept-Language': 'ja-JP,ja;q=0.9,en;q=0.8'
    });

    logger.info('Nifty parser browser configured');
  }

  async navigateToPage(url) {
    try {
      logger.info(`Navigating to: ${url}`);

      await this.navigateWithRetry(this.page, url);

      // Wait for main content to load
      try {
        await this.waitForSelector(this.page, '.bukken_list, .search_result');
      } catch (error) {
        logger.warn('Main content selector not found, continuing...');
      }

      // Handle any popup overlays
      await this.handlePopups();

      return true;
    } catch (error) {
      logger.error(`Failed to navigate to ${url}:`, error);
      throw error;
    }
  }

  async handlePopups() {
    try {
      // Close cookie consent if present
      const cookieClose = await this.page.$('.cookie-consent .close, .modal-close');
      if (cookieClose) {
        await cookieClose.click();
        await this.page.waitForTimeout(1000);
        logger.debug('Closed cookie consent popup');
      }

      // Close any other modal overlays
      const modalClose = await this.page.$('.modal .close, .overlay .close');
      if (modalClose) {
        await modalClose.click();
        await this.page.waitForTimeout(1000);
        logger.debug('Closed modal popup');
      }
    } catch (error) {
      logger.debug('No popups to handle or error handling popups:', error.message);
    }
  }

  async extractListItems() {
    try {
      const items = await this.page.evaluate((selectors) => {
        const listItems = document.querySelectorAll(selectors.listItem);
        const results = [];

        listItems.forEach((item, index) => {
          try {
            const titleElement = item.querySelector(selectors.title);
            const priceElement = item.querySelector(selectors.price);
            const locationElement = item.querySelector(selectors.location);
            const areaElement = item.querySelector(selectors.area);

            const property = {
              id: `nifty-${Date.now()}-${index}`,
              title: titleElement?.textContent?.trim() || '',
              price: priceElement?.textContent?.trim() || '',
              location: locationElement?.textContent?.trim() || '',
              area: areaElement?.textContent?.trim() || '',
              url: titleElement?.href || '',
              source: 'nifty.com',
              scrapedAt: new Date().toISOString()
            };

            // Extract additional details if available
            const detailsElement = item.querySelector(selectors.details);
            if (detailsElement) {
              property.details = detailsElement.textContent?.trim() || '';
            }

            // Extract property description
            const descElement = item.querySelector(selectors.description);
            if (descElement) {
              property.description = descElement.textContent?.trim() || '';
            }

            // Only add if we have essential data
            if (property.title && (property.price || property.location)) {
              results.push(property);
            }
          } catch (error) {
            console.log('Error extracting item:', error.message);
          }
        });

        return results;
      }, this.selectors);

      logger.info(`Extracted ${items.length} properties from list page`);
      return items;
    } catch (error) {
      logger.error('Failed to extract list items:', error);
      throw error;
    }
  }

  async extractPropertyDetails(url) {
    try {
      const detailPage = await this.createPage();

      await detailPage.setExtraHTTPHeaders({
        'Accept-Language': 'ja-JP,ja;q=0.9,en;q=0.8'
      });

      await this.navigateWithRetry(detailPage, url);

      const details = {
        fullTitle: await this.extractText(detailPage, '.bukken_name, .property-title'),
        fullPrice: await this.extractText(detailPage, '.kakaku, .price'),
        fullLocation: await this.extractText(detailPage, '.bukken_address, .address'),
        propertyType: await this.extractText(detailPage, '.bukken_type, .property-type'),
        area: await this.extractText(detailPage, '.menseki, .area'),
        buildingType: await this.extractText(detailPage, '.kouzou, .building-type'),
        age: await this.extractText(detailPage, '.nensu, .age'),
        transportation: await this.extractText(detailPage, '.koutuu, .transportation'),
        facilities: await this.extractText(detailPage, '.shisetsu, .facilities'),
        features: await this.extractText(detailPage, '.tokuchou, .features'),
        contact: await this.extractText(detailPage, '.contact, .inquire'),
        images: await detailPage.evaluate(() => {
          return Array.from(document.querySelectorAll('.property-images img, .bukken-images img'))
            .map(img => img.src).filter(src => src && src.startsWith('http'));
        })
      };

      await this.closePage(detailPage);

      logger.debug(`Extracted detailed information for: ${details.fullTitle}`);
      return details;
    } catch (error) {
      logger.error(`Failed to extract details from ${url}:`, error);
      return {};
    }
  }

  async hasNextPage() {
    try {
      const nextPageElement = await this.page.$(this.selectors.nextPage);
      const hasNext = !!nextPageElement;

      if (hasNext) {
        const isDisabled = await this.page.evaluate((selector) => {
          const element = document.querySelector(selector);
          return element?.classList.contains('disabled') ||
                 element?.getAttribute('href') === null ||
                 element?.getAttribute('href') === '#';
        }, this.selectors.nextPage);

        return !isDisabled;
      }

      return false;
    } catch (error) {
      logger.error('Error checking for next page:', error);
      return false;
    }
  }

  async navigateToNextPage() {
    try {
      const nextPageElement = await this.page.$(this.selectors.nextPage);
      if (!nextPageElement) {
        throw new Error('Next page element not found');
      }

      const nextUrl = await this.extractAttribute(this.page, this.selectors.nextPage, 'href');

      if (!nextUrl || nextUrl === '#') {
        throw new Error('Invalid next page URL');
      }

      logger.info(`Navigating to next page: ${nextUrl}`);

      await this.navigateWithRetry(this.page, nextUrl);

      // Wait for content to load
      await this.waitForSelector(this.page, this.selectors.listItem);

      return true;
    } catch (error) {
      logger.error('Failed to navigate to next page:', error);
      throw error;
    }
  }

  cleanPropertyData(property) {
    // Clean and normalize property data for Nifty.com
    const cleaned = { ...property };

    // Clean price (remove extra whitespace and format)
    if (cleaned.price) {
      cleaned.price = cleaned.price
        .replace(/\s+/g, ' ')
        .replace(/円.*/, '円')
        .trim();
    }

    // Clean location
    if (cleaned.location) {
      cleaned.location = cleaned.location
        .replace(/\s+/g, ' ')
        .trim();
    }

    // Clean area
    if (cleaned.area) {
      cleaned.area = cleaned.area
        .replace(/\s+/g, ' ')
        .trim();
    }

    // Ensure URL is absolute
    if (cleaned.url && !cleaned.url.startsWith('http')) {
      cleaned.url = this.baseUrl + cleaned.url;
    }

    // Add website metadata
    cleaned.website = this.website;
    cleaned.source = 'nifty.com';

    return cleaned;
  }

  async scrapeListPage(url, maxPages = 10) {
    try {
      await this.setupBrowser();
      await this.navigateToPage(url);

      const allProperties = [];
      let currentPage = 1;

      while (currentPage <= maxPages) {
        logger.info(`Scraping page ${currentPage}/${maxPages}`);

        // Extract properties from current page
        const properties = await this.extractListItems();
        const cleanedProperties = properties.map(p => this.cleanPropertyData(p));

        allProperties.push(...cleanedProperties);

        logger.info(`Found ${properties.length} properties on page ${currentPage}`);

        // Check for next page
        if (currentPage < maxPages && await this.hasNextPage()) {
          await this.navigateToNextPage();
          await this.delay(this.rateLimit.delay); // Rate limiting
          currentPage++;
        } else {
          break;
        }
      }

      logger.info(`Total properties scraped: ${allProperties.length}`);
      return allProperties;
    } catch (error) {
      logger.error('Error in scrapeListPage:', error);
      throw error;
    } finally {
      await this.stop();
    }
  }

  async scrapeWithDetails(url, maxPages = 10) {
    try {
      const listProperties = await this.scrapeListPage(url, maxPages);

      logger.info(`Scraping details for ${listProperties.length} properties`);

      // Limit concurrent detail scraping to avoid overwhelming the server
      const batchSize = 3;
      const detailedProperties = [];

      for (let i = 0; i < listProperties.length; i += batchSize) {
        const batch = listProperties.slice(i, i + batchSize);

        const batchPromises = batch.map(async (property) => {
          if (property.url) {
            try {
              const details = await this.extractPropertyDetails(property.url);
              return { ...property, ...details };
            } catch (error) {
              logger.warn(`Failed to get details for ${property.url}:`, error.message);
              return property;
            }
          }
          return property;
        });

        const batchResults = await Promise.all(batchPromises);
        detailedProperties.push(...batchResults);

        // Rate limiting between batches
        if (i + batchSize < listProperties.length) {
          await this.delay(this.rateLimit.delay * 2);
        }
      }

      logger.info(`Completed scraping with details for ${detailedProperties.length} properties`);
      return detailedProperties;
    } catch (error) {
      logger.error('Error in scrapeWithDetails:', error);
      throw error;
    }
  }
}

module.exports = NiftyParser;