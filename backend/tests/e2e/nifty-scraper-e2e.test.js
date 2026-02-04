const { describe, it, expect, beforeAll, afterAll } = require('@jest/globals');
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const NiftyParser = require('../../src/services/parsers/NiftyParser');
const { connectTestDB, cleanupTestDB } = require('../helpers/testDB');

describe('Nifty Scraper E2E Tests (Offline)', () => {
  let parser;
  let mockResponses = {};

  beforeAll(async () => {
    await connectTestDB();

    // Load fixtures
    const fixturesDir = path.join(__dirname, '../fixtures/html');
    const fixtureMap = {
      '/tochi/saitama/sokashi_ct/detail': 'nifty_land_detail.html',
      '/tochi/saitama/sokashi_ct/': 'nifty_land_list.html',
      '/chuko-ikkodate/saitama/sokashi_ct/detail': 'nifty_old_house_detail.html',
      '/chuko-ikkodate/saitama/sokashi_ct/': 'nifty_old_house_list.html',
      '/shinchiku-ikkodate/saitama/sokashi_ct/detail': 'nifty_new_house_detail.html',
      '/shinchiku-ikkodate/saitama/sokashi_ct/': 'nifty_new_house_list.html'
    };

    for (const [pattern, filename] of Object.entries(fixtureMap)) {
      const filePath = path.join(fixturesDir, filename);
      if (fs.existsSync(filePath)) {
        mockResponses[pattern] = fs.readFileSync(filePath, 'utf8');
      } else {
        console.warn(`Fixture missing: ${filename}`);
      }
    }
  }, 30000);

  afterAll(async () => {
    await cleanupTestDB();
  });

  const createParser = () => {
    return new NiftyParser({
      mockResponses,
      headless: true
    });
  };

  describe('Land Properties (Tochi)', () => {
    it('should scrape land list page correctly', async () => {
      const parser = createParser();
      const url = 'https://myhome.nifty.com/tochi/saitama/sokashi_ct/';
      const results = await parser.scrapeListPage(url, 1);

      expect(results.length).toBeGreaterThan(0);
      expect(results[0].propertyType).toBe('land');
      console.log(`✅ Land properties found: ${results.length}`);
    }, 30000);
  });

  describe('Used House Properties (Chuko Ikkodate)', () => {
    it('should scrape used house list page correctly', async () => {
      const parser = createParser();
      const url = 'https://myhome.nifty.com/chuko-ikkodate/saitama/sokashi_ct/';
      const results = await parser.scrapeListPage(url, 1);

      expect(results.length).toBeGreaterThan(0);
      expect(results[0].propertyType).toBe('used_house');
      console.log(`✅ Used House properties found: ${results.length}`);
    }, 30000);
  });

  describe('New House Properties (Shinchiku Ikkodate)', () => {
    it('should scrape new house list page correctly', async () => {
      const parser = createParser();
      const url = 'https://myhome.nifty.com/shinchiku-ikkodate/saitama/sokashi_ct/';
      const results = await parser.scrapeListPage(url, 1);

      expect(results.length).toBeGreaterThan(0);
      expect(results[0].propertyType).toBe('new_house');
      console.log(`✅ New House properties found: ${results.length}`);
    }, 30000);
  });
});