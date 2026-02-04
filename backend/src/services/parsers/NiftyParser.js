const ScraperBase = require('../scraper/ScraperBase');
const { createLogger } = require('../../utils/logger');
const LandStrategy = require('./strategies/LandStrategy');
const OldHouseStrategy = require('./strategies/OldHouseStrategy');
const NewHouseStrategy = require('./strategies/NewHouseStrategy');
const PropertyStrategy = require('./strategies/PropertyStrategy');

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

    // Initialize strategies
    this.strategies = [
      new LandStrategy(this),
      new OldHouseStrategy(this),
      new NewHouseStrategy(this)
    ];
    this.defaultStrategy = new PropertyStrategy(this);

    // Mock responses for testing
    this.mockResponses = options.mockResponses || null;
  }

  getStrategy(url) {
    return this.strategies.find(s => s.matches(url)) || this.defaultStrategy;
  }

  async setupBrowser() {
    await this.initBrowser();
    this.page = await this.createPage();

    // Set Japanese locale
    await this.page.setExtraHTTPHeaders({
      'Accept-Language': 'ja-JP,ja;q=0.9,en;q=0.8'
    });

    logger.info('Nifty parser browser configured');

    // Log browser console messages
    this.page.on('console', msg => logger.debug(`Browser console: ${msg.text()}`));

    // Handle request interception with Playwright
    await this.page.route('**/*', async (route) => {
      try {
        const request = route.request();
        const url = request.url();

        // Handle mocks if present
        if (this.mockResponses) {
          const matchedPattern = Object.keys(this.mockResponses).find(pattern => url.includes(pattern));
          if (matchedPattern) {
            logger.info(`Serving mock for ${url} (matched ${matchedPattern})`);
            await route.fulfill({
              status: 200,
              contentType: 'text/html',
              body: this.mockResponses[matchedPattern]
            });
            return;
          }
        }

        const resourceType = request.resourceType();
        if (['image', 'stylesheet', 'font', 'media'].includes(resourceType)) {
          await route.abort();
        } else {
          await route.continue();
        }
      } catch (error) {
        // Ignore errors (e.g. route already handled)
        try { await route.continue(); } catch (e) { }
      }
    });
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

  // Granular extraction methods for testing and better structure
  extractPrice(text) {
    if (!text) return null;

    // Handle special cases
    if (['要問合', '応談', '相談', '価格未定'].includes(text)) return null;

    // Normalize text
    let normalized = text.replace(/,/g, '').trim();

    // Handle 億 (100,000,000) and 万 (10,000)
    let value = 0;

    const okuMatch = normalized.match(/(\d+)億/);
    if (okuMatch) {
      value += parseInt(okuMatch[1]) * 10000; // Convert to 万円 (1億 = 10000万円)
      normalized = normalized.replace(/(\d+)億/, '');
    }

    const manMatch = normalized.match(/(\d+)万/);
    if (manMatch) {
      value += parseInt(manMatch[1]);
    } else if (!okuMatch && /^\d+$/.test(normalized)) {
      // If just a number, assume it's already parsed or raw
      value = parseInt(normalized);
    }

    return value > 0 ? value : null;
  }

  extractLocation(text) {
    if (!text) return {};

    // Handle case where input might be an object (from some tests)
    if (typeof text === 'object' && text.address) {
      text = text.address;
    }
    if (typeof text !== 'string') return {};

    let prefecture = null;
    let city = null;
    let district = null;
    let houseNumber = null;

    // Extract Prefecture
    const prefMatch = text.match(/(.+?[都道府県])/);
    if (prefMatch) {
      prefecture = prefMatch[1];
      text = text.substring(prefMatch[0].length);
    }

    // Extract City
    const cityMatch = text.match(/(.+?[市区町村])/);
    if (cityMatch) {
      city = cityMatch[1];
      text = text.substring(cityMatch[0].length);
    }

    // Extract District and House Number
    // Simple heuristic: if it contains numbers like 1-2-3, split there
    const numberMatch = text.match(/(\d+[-\d]*)$/);
    if (numberMatch) {
      houseNumber = numberMatch[1];
      district = text.substring(0, text.length - houseNumber.length).trim();
    } else {
      district = text.trim();
    }

    const result = {};
    if (prefecture) result.prefecture = prefecture;
    if (city) result.city = city;
    if (district) result.district = district;
    if (houseNumber) result.houseNumber = houseNumber;
    result.fullAddress = (prefecture || '') + (city || '') + (district || '') + (houseNumber || '');

    return result;
  }

  extractTransportation(text) {
    if (!text) return [];

    const lines = text.split('\n').map(t => t.trim()).filter(t => t);

    return lines.map(line => {
      // Regex to match "Line Station Time" pattern
      // Example: "Tobu Skytree Line Soka Station 5 min walk"
      const stationMatch = line.match(/(.+?線)\s+(.+?駅)/);
      // Supports:
      // "Line Station 5 min walk"
      // "Station 5 min walk"
      // "Station (Line) 5 min walk"

      let lineName = null;
      let stationName = null;
      let walkingTime = null;

      // Extract walking time
      const walkMatch = line.match(/徒歩(\d+)分/);
      if (walkMatch) {
        walkingTime = parseInt(walkMatch[1]);
      }

      // Extract Line and Station
      // Case 1: "Line Station"
      const lineStationMatch = line.match(/(.+?線)\s+(.+?駅)/);
      if (lineStationMatch) {
        lineName = lineStationMatch[1];
        stationName = lineStationMatch[2];
      } else {
        // Case 2: "Station (Line)"
        const stationLineMatch = line.match(/(.+?駅)(?:（(.+?)）)?/);
        if (stationLineMatch) {
          stationName = stationLineMatch[1];
          if (stationLineMatch[2]) lineName = stationLineMatch[2];
        } else {
          // Case 3: Just "Station" at start
          const simpleStationMatch = line.match(/^(.+?駅)/);
          if (simpleStationMatch) {
            stationName = simpleStationMatch[1];
          }
        }
      }

      // Clean up station name if it captured extra text
      if (stationName && stationName.includes('まで')) {
        stationName = stationName.replace('まで', '');
      }

      const result = {
        stationName: stationName,
        walkingTime: walkingTime,
        transportType: 'train'
      };

      if (lineName) result.line = lineName;

      return result;
    });
  }

  extractArea(text) {
    if (!text) return {};

    // Extract square meters (supports m2, m², ㎡, 平米)
    const sqmMatch = text.match(/([\d.]+)(?:m2|m²|㎡|平米)/);
    // Extract tsubo
    const tsuboMatch = text.match(/([\d.]+)坪/);

    return {
      squareMeters: sqmMatch ? parseFloat(sqmMatch[1]) : null,
      tsubo: tsuboMatch ? parseFloat(tsuboMatch[1]) : null
    };
  }

  extractBuildingRestrictions(text) {
    if (!text) return {};

    // Example: "建ぺい率 60% 容積率 200%"
    // Supports: 建ぺい率, 建蔽率, full-width %, spaces
    const coverageMatch = text.match(/(?:建ぺい率|建蔽率).*?(\d+)(?:%|％)/);
    const floorMatch = text.match(/容積率.*?(\d+)(?:%|％)/);

    return {
      buildingCoverageRatio: coverageMatch ? parseInt(coverageMatch[1]) : null,
      floorAreaRatio: floorMatch ? parseInt(floorMatch[1]) : null
    };
  }

  extractBuildingConditions(text) {
    if (!text) return {}; // Test expects object wrapper
    return {
      buildingConditions: text
    };
  }

  isValidProperty(property) {
    if (!property) return false;

    // Required fields based on test expectations
    if (!property.title) return false;
    if (!property.location) return false;
    if (!property.area) return false;

    // Source validation
    if (property.source && !property.source.includes('nifty')) return false;

    // Price validation if present
    if (property.price !== undefined && property.price !== null) {
      if (typeof property.price === 'string' && property.price.trim() === '') return false;
    }

    return true;
  }

  cleanProperty(property) {
    return this.cleanPropertyData(property);
  }

  async extractListItems() {
    try {
      // We need to expose the methods to the browser context or use them after extraction
      // Since we can't easily pass class methods to page.evaluate, we'll extract raw data first
      // and then process it in Node.js context using our nice methods

      const currentUrl = this.page.url();
      const strategy = this.getStrategy(currentUrl);
      const selectors = strategy.getSelectors();

      const rawItems = await this.page.evaluate((selectors) => {
        const listItems = document.querySelectorAll(selectors.listItem);
        console.log(`Found ${listItems.length} items with selector ${selectors.listItem}`);
        const results = [];

        listItems.forEach((item, index) => {
          try {
            const titleElement = item.querySelector(selectors.title);
            const priceElement = item.querySelector(selectors.price);
            const locationElement = item.querySelector(selectors.location);
            const areaElement = item.querySelector(selectors.area);
            const detailsElement = item.querySelector(selectors.details);
            const descElement = item.querySelector(selectors.description);
            const transportElement = item.querySelector(selectors.transportation);

            results.push({
              id: `nifty-${Date.now()}-${index}`,
              title: titleElement?.textContent?.trim() || '',
              price: priceElement?.textContent?.trim() || '',
              location: locationElement?.textContent?.trim() || '',
              area: areaElement?.textContent?.trim() || '',
              url: titleElement?.href || '',
              details: detailsElement?.textContent?.trim() || '',
              description: descElement?.textContent?.trim() || '',
              transportationRaw: transportElement?.textContent?.trim() || '',
              source: 'nifty.com',
              scrapedAt: new Date().toISOString()
            });
          } catch (error) {
            // console.log('Error extracting item:', error.message);
          }
        });

        return results;
      }, selectors);

      // Now process with our class methods
      const processedItems = rawItems.map(item => {
        // Enrich with parsed data using strategy
        const processed = strategy.processListItem(item);

        if (this.isValidProperty(processed)) {
          return processed;
        }
        return null;
      }).filter(item => item !== null);

      logger.info(`Extracted ${processedItems.length} properties from list page`);
      return processedItems;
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

      const rawDetails = {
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

      // Use our granular methods to process some of this data
      const locationData = this.extractLocation(rawDetails.fullLocation);
      const transportData = this.extractTransportation(rawDetails.transportation);
      const areaData = this.extractArea(rawDetails.area);
      const buildingRestrictions = this.extractBuildingRestrictions(rawDetails.features); // Assuming features might contain this

      let details = {
        ...rawDetails,
        ...locationData,
        ...areaData,
        ...buildingRestrictions,
        transportationDetails: transportData
      };

      // Apply strategy processing
      const strategy = this.getStrategy(url);
      details = strategy.processDetail(details);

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
    if (!property) return null;

    // Clean and normalize property data for Nifty.com
    const cleaned = { ...property };

    // Parse price
    if (cleaned.price && typeof cleaned.price === 'string') {
      const parsedPrice = this.extractPrice(cleaned.price);
      if (parsedPrice) {
        cleaned.price = parsedPrice;
      } else {
        // Keep original if parsing fails but it's not empty, or set to null?
        // For now, if it's a string like "要問合", extractPrice returns null.
        // We might want to keep the string if it's special?
        // But the test expects a number.
        // If we can't parse it, maybe we should leave it as is or set to 0?
        // Let's leave it as is if null, or maybe the test filters out non-numbers?
        // The test filters: p.price && p.price !== '要問合'
        // So if we return null, it's fine.
      }
    }

    // Parse location
    if (cleaned.location) {
      if (typeof cleaned.location === 'string') {
        const locData = this.extractLocation(cleaned.location);
        cleaned.location = {
          ...locData,
          address: locData.fullAddress
        };
        delete cleaned.location.fullAddress;
      } else if (typeof cleaned.location === 'object' && cleaned.location.address) {
        // Handle object case from tests
        cleaned.location.address = cleaned.location.address
          .replace(/\s+/g, ' ')
          .trim();
      }
    }

    // Parse area
    if (cleaned.area && typeof cleaned.area === 'string') {
      const areaData = this.extractArea(cleaned.area);
      cleaned.area = {
        land: areaData
      };
    }

    // Ensure URL is absolute
    if (cleaned.url && typeof cleaned.url === 'string' && !cleaned.url.startsWith('http')) {
      cleaned.url = this.baseUrl + cleaned.url;
    }

    // Add website metadata
    cleaned.website = this.website;
    cleaned.source = 'nifty'; // Match test expectation 'nifty' not 'nifty.com'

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
        const cleanedProperties = properties.map(p => this.cleanPropertyData(p)).filter(p => p !== null);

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