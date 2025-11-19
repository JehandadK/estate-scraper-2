const { chromium, firefox, webkit } = require('playwright');
const { createLogger } = require('../../utils/logger');
const { SCRAPER_CONFIG } = require('../../../../shared/types');
const { cacheService } = require('../cacheService');

class ScraperBase {
  constructor(config = {}) {
    this.logger = createLogger('SCRAPER_BASE');
    this.config = {
      headless: config.headless !== false, // Default to headless
      delayMin: config.delayMin || 1000,
      delayMax: config.delayMax || 3000,
      timeout: config.timeout || 30000,
      maxRetries: config.maxRetries || 3,
      concurrentLimit: config.concurrentLimit || 3,
      browserType: config.browserType || 'chromium', // chromium, firefox, webkit
      userAgent: config.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      viewport: config.viewport || { width: 1366, height: 768 },
      enableCache: config.enableCache !== false, // Default to enabled
      ...config
    };

    this.browser = null;
    this.context = null;
    this.pages = [];
    this.isRunning = false;
    this.startTime = null;
    this.cache = cacheService;
    this.stats = {
      pagesVisited: 0,
      itemsScraped: 0,
      errors: 0,
      retries: 0,
      cacheHits: 0,
      cacheMisses: 0
    };
  }

  // Browser management
  async initBrowser() {
    try {
      this.logger.info('Initializing Playwright browser...', {
        browserType: this.config.browserType,
        headless: this.config.headless
      });

      const browserEngine = {
        chromium,
        firefox,
        webkit
      }[this.config.browserType] || chromium;

      const launchOptions = {
        headless: this.config.headless,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-web-security',
          '--disable-features=VizDisplayCompositor'
        ]
      };

      // Use custom executable path if provided
      if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH && this.config.browserType === 'chromium') {
        launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
      }

      this.browser = await browserEngine.launch(launchOptions);

      // Create browser context with additional settings
      this.context = await this.browser.newContext({
        userAgent: this.config.userAgent,
        viewport: this.config.viewport,
        ignoreHTTPSErrors: true,
        extraHTTPHeaders: {
          'Accept-Language': 'en-US,en;q=0.9,ja;q=0.8'
        }
      });

      this.logger.info('Playwright browser initialized successfully', {
        browserType: this.config.browserType,
        version: this.browser.version()
      });

      return this.browser;
    } catch (error) {
      this.logger.error('Failed to initialize browser', { error: error.message });
      throw error;
    }
  }

  async createPage() {
    if (!this.context) {
      await this.initBrowser();
    }

    try {
      const page = await this.context.newPage();

      // Set default timeout
      page.setDefaultTimeout(this.config.timeout);
      page.setDefaultNavigationTimeout(this.config.timeout);

      // Block unnecessary resources for better performance
      await page.route('**/*', (route) => {
        const resourceType = route.request().resourceType();
        if (['image', 'stylesheet', 'font', 'media'].includes(resourceType)) {
          route.abort();
        } else {
          route.continue();
        }
      });

      // Error handling
      page.on('pageerror', (error) => {
        this.logger.error('Page script error occurred', {
          error: error.message,
          url: page.url()
        });
        this.stats.errors++;
      });

      page.on('crash', () => {
        this.logger.error('Page crashed', { url: page.url() });
        this.stats.errors++;
      });

      this.pages.push(page);
      this.logger.debug('New Playwright page created', { totalPages: this.pages.length });

      return page;
    } catch (error) {
      this.logger.error('Failed to create page', { error: error.message });
      throw error;
    }
  }

  async closePage(page) {
    try {
      const index = this.pages.indexOf(page);
      if (index > -1) {
        this.pages.splice(index, 1);
      }

      if (!page.isClosed()) {
        await page.close();
      }

      this.logger.debug('Page closed', { remainingPages: this.pages.length });
    } catch (error) {
      this.logger.error('Error closing page', { error: error.message });
    }
  }

  async closeBrowser() {
    try {
      if (this.browser) {
        // Close all pages first
        for (const page of this.pages) {
          await this.closePage(page);
        }

        await this.browser.close();
        this.browser = null;
        this.pages = [];
        this.logger.info('Browser closed successfully');
      }
    } catch (error) {
      this.logger.error('Error closing browser', { error: error.message });
    }
  }

  // Navigation helpers
  async navigateWithRetry(page, url, maxRetries = null) {
    const retries = maxRetries || this.config.maxRetries;
    let lastError = null;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        this.logger.debug(`Navigating to ${url} (attempt ${attempt}/${retries})`);

        const response = await page.goto(url, {
          waitUntil: 'networkidle',
          timeout: this.config.timeout
        });

        if (response && response.ok()) {
          this.stats.pagesVisited++;
          this.logger.debug('Navigation successful', {
            url,
            status: response.status(),
            attempt
          });
          return response;
        } else {
          throw new Error(`HTTP ${response?.status() || 'unknown'}: ${response?.statusText() || 'unknown error'}`);
        }
      } catch (error) {
        lastError = error;
        this.stats.retries++;
        this.logger.warn(`Navigation attempt ${attempt} failed`, {
          url,
          error: error.message,
          attempt,
          maxRetries: retries
        });

        if (attempt < retries) {
          await this.delay(1000); // Use fixed delay instead of SCRAPER_CONFIG.RETRY_DELAY
        }
      }
    }

    this.stats.errors++;
    this.logger.error('Navigation failed after all retries', {
      url,
      maxRetries: retries,
      error: lastError?.message
    });
    throw lastError;
  }

  async waitForSelector(page, selector, options = {}) {
    try {
      const element = await page.waitForSelector(selector, {
        timeout: this.config.timeout,
        ...options
      });
      return element;
    } catch (error) {
      this.logger.error('Selector not found', {
        selector,
        url: page.url(),
        error: error.message
      });
      throw error;
    }
  }

  async extractText(page, selector, defaultValue = null) {
    try {
      const element = await page.$(selector);
      if (element) {
        const text = await element.textContent();
        return text?.trim() || defaultValue;
      }
      return defaultValue;
    } catch (error) {
      this.logger.debug('Text extraction failed', {
        selector,
        error: error.message
      });
      return defaultValue;
    }
  }

  async extractAttribute(page, selector, attribute, defaultValue = null) {
    try {
      const element = await page.$(selector);
      if (element) {
        const value = await element.getAttribute(attribute);
        return value || defaultValue;
      }
      return defaultValue;
    } catch (error) {
      this.logger.debug('Attribute extraction failed', {
        selector,
        attribute,
        error: error.message
      });
      return defaultValue;
    }
  }

  async extractMultiple(page, selector, extractor = null) {
    try {
      const elements = await page.$$(selector);
      const results = [];

      for (const element of elements) {
        if (extractor && typeof extractor === 'function') {
          const result = await extractor(element, page);
          results.push(result);
        } else {
          const text = await element.textContent();
          results.push(text?.trim());
        }
      }

      return results;
    } catch (error) {
      this.logger.error('Multiple element extraction failed', {
        selector,
        error: error.message
      });
      return [];
    }
  }

  // Utility methods
  async delay(ms = null) {
    const delayTime = ms || this.randomDelay();
    this.logger.silly(`Delaying for ${delayTime}ms`);
    return new Promise(resolve => setTimeout(resolve, delayTime));
  }

  randomDelay() {
    const min = this.config.delayMin;
    const max = this.config.delayMax;
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  async takeScreenshot(page, filename = null) {
    try {
      const screenshotName = filename || `screenshot_${Date.now()}.png`;
      const screenshotPath = `./screenshots/${screenshotName}`;

      await page.screenshot({
        path: screenshotPath,
        fullPage: true
      });

      this.logger.debug('Screenshot taken', { path: screenshotPath });
      return screenshotPath;
    } catch (error) {
      this.logger.error('Screenshot failed', { error: error.message });
      return null;
    }
  }

  // Status and statistics
  getStats() {
    const runtime = this.startTime ? Date.now() - this.startTime : 0;
    return {
      ...this.stats,
      runtime,
      isRunning: this.isRunning,
      activeBrowser: !!this.browser,
      activePages: this.pages.length,
      averagePageTime: this.stats.pagesVisited > 0 ? runtime / this.stats.pagesVisited : 0
    };
  }

  resetStats() {
    this.stats = {
      pagesVisited: 0,
      itemsScraped: 0,
      errors: 0,
      retries: 0
    };
    this.startTime = null;
  }

  // Lifecycle methods (to be overridden by subclasses)
  async start() {
    this.isRunning = true;
    this.startTime = Date.now();
    this.logger.info('Scraper started');
  }

  async stop() {
    this.isRunning = false;
    await this.closeBrowser();
    this.logger.info('Scraper stopped', { stats: this.getStats() });
  }

  // Abstract methods (must be implemented by subclasses)
  async scrape() {
    throw new Error('scrape() method must be implemented by subclass');
  }

  async parsePage(page, url) {
    throw new Error('parsePage() method must be implemented by subclass');
  }

  // Cleanup
  async cleanup() {
    try {
      await this.stop();
    } catch (error) {
      this.logger.error('Cleanup failed', { error: error.message });
    }
  }
}

module.exports = ScraperBase;