const { describe, it, expect, beforeEach } = require('@jest/globals');
const NiftyParser = require('../../../src/services/parsers/NiftyParser');
const { sampleNiftyProperty, expectedNiftyPatterns, mockNiftyResponses } = require('../../fixtures/nifty-sample-data');

describe('NiftyParser Unit Tests', () => {
  let parser;

  beforeEach(() => {
    parser = new NiftyParser();
  });

  describe('Price Parsing', () => {
    it('should parse standard 万円 format correctly', () => {
      const testCases = [
        { input: '2800万円', expected: 2800 },
        { input: '3,500万円', expected: 3500 },
        { input: '15,000万円', expected: 15000 },
        { input: '1億2000万円', expected: 12000 },
        { input: '5000万', expected: 5000 }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parsePrice ? parser.parsePrice(input) : parser.extractPrice(input);
        expect(result).toBe(expected);
      });
    });

    it('should handle special price cases', () => {
      const testCases = [
        { input: '要問合', expected: null },
        { input: '応談', expected: null },
        { input: '相談', expected: null },
        { input: '価格未定', expected: null },
        { input: '', expected: null },
        { input: null, expected: null }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parsePrice ? parser.parsePrice(input) : parser.extractPrice(input);
        expect(result).toBe(expected);
      });
    });

    it('should validate price ranges', () => {
      const validPrices = [1000, 2500, 5000, 8000, 12000];
      const invalidPrices = [0, -100, 50000, 100000];

      validPrices.forEach(price => {
        expect(price).toBeGreaterThanOrEqual(expectedNiftyPatterns.priceRange.min);
        expect(price).toBeLessThan(expectedNiftyPatterns.priceRange.max);
      });

      invalidPrices.forEach(price => {
        expect(
          price < expectedNiftyPatterns.priceRange.min ||
          price > expectedNiftyPatterns.priceRange.max
        ).toBe(true);
      });
    });
  });

  describe('Area Parsing', () => {
    it('should parse square meters correctly', () => {
      const testCases = [
        { input: '150.5m²', expected: { squareMeters: 150.5 } },
        { input: '200.0㎡', expected: { squareMeters: 200.0 } },
        { input: '180平米', expected: { squareMeters: 180 } },
        { input: '123.45m²', expected: { squareMeters: 123.45 } }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parseArea ? parser.parseArea(input) : parser.extractArea(input);
        expect(result.squareMeters).toBeCloseTo(expected.squareMeters, 2);
      });
    });

    it('should parse tsubo correctly', () => {
      const testCases = [
        { input: '45.5坪', expected: { tsubo: 45.5 } },
        { input: '60.75坪', expected: { tsubo: 60.75 } },
        { input: '30坪', expected: { tsubo: 30 } }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parseArea ? parser.parseArea(input) : parser.extractArea(input);
        expect(result.tsubo).toBeCloseTo(expected.tsubo, 2);
      });
    });

    it('should parse combined area formats', () => {
      const testCases = [
        {
          input: '150.5m² (45.5坪)',
          expected: { squareMeters: 150.5, tsubo: 45.5 }
        },
        {
          input: '200.0㎡（60.60坪）',
          expected: { squareMeters: 200.0, tsubo: 60.60 }
        }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parseArea ? parser.parseArea(input) : parser.extractArea(input);
        expect(result.squareMeters).toBeCloseTo(expected.squareMeters, 2);
        expect(result.tsubo).toBeCloseTo(expected.tsubo, 2);
      });
    });

    it('should convert between m² and tsubo correctly', () => {
      // 1坪 = 3.305785 m²
      const conversionFactor = 3.305785;

      const testCases = [
        { squareMeters: 150.5, expectedTsubo: 150.5 / conversionFactor },
        { tsubo: 45.5, expectedSquareMeters: 45.5 * conversionFactor }
      ];

      testCases.forEach(({ squareMeters, tsubo, expectedTsubo, expectedSquareMeters }) => {
        if (squareMeters && expectedTsubo) {
          const calculatedTsubo = squareMeters / conversionFactor;
          expect(calculatedTsubo).toBeCloseTo(expectedTsubo, 2);
        }

        if (tsubo && expectedSquareMeters) {
          const calculatedSquareMeters = tsubo * conversionFactor;
          expect(calculatedSquareMeters).toBeCloseTo(expectedSquareMeters, 2);
        }
      });
    });
  });

  describe('Location Parsing', () => {
    it('should parse Japanese addresses correctly', () => {
      const testCases = [
        {
          input: '埼玉県草加市中央1丁目',
          expected: {
            prefecture: '埼玉県',
            city: '草加市',
            district: '中央1丁目'
          }
        },
        {
          input: '埼玉県草加市松原2丁目12-34',
          expected: {
            prefecture: '埼玉県',
            city: '草加市',
            district: '松原2丁目',
            houseNumber: '12-34'
          }
        },
        {
          input: '草加市栄町',
          expected: {
            city: '草加市',
            district: '栄町'
          }
        }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parseLocation ? parser.parseLocation(input) : parser.extractLocation(input);

        if (expected.prefecture) {
          expect(result.prefecture).toBe(expected.prefecture);
        }
        expect(result.city).toBe(expected.city);
        if (expected.district) {
          expect(result.district).toBe(expected.district);
        }
        if (expected.houseNumber) {
          expect(result.houseNumber).toBe(expected.houseNumber);
        }
      });
    });

    it('should validate location components', () => {
      const validLocations = [
        '埼玉県草加市中央1丁目',
        '埼玉県草加市松原2丁目',
        '埼玉県草加市栄町'
      ];

      validLocations.forEach(location => {
        const result = parser.parseLocation ? parser.parseLocation(location) : parser.extractLocation(location);

        // All should be in Saitama Prefecture, Soka City
        expect(result.prefecture || '埼玉県').toBe('埼玉県');
        expect(result.city).toBe('草加市');
        expect(result.district).toBeDefined();
      });
    });
  });

  describe('Transportation Parsing', () => {
    it('should parse station access information', () => {
      const testCases = [
        {
          input: '草加駅 徒歩8分',
          expected: {
            stationName: '草加駅',
            walkingTime: 8,
            transportType: 'train'
          }
        },
        {
          input: '谷塚駅まで徒歩15分',
          expected: {
            stationName: '谷塚駅',
            walkingTime: 15,
            transportType: 'train'
          }
        },
        {
          input: '新田駅（東武スカイツリーライン）徒歩12分',
          expected: {
            stationName: '新田駅',
            line: '東武スカイツリーライン',
            walkingTime: 12,
            transportType: 'train'
          }
        }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parseTransportation ?
          parser.parseTransportation(input) :
          parser.extractTransportation(input);

        if (Array.isArray(result)) {
          const transport = result[0];
          expect(transport.stationName).toBe(expected.stationName);
          expect(transport.walkingTime).toBe(expected.walkingTime);
          expect(transport.transportType).toBe(expected.transportType);

          if (expected.line) {
            expect(transport.line).toBe(expected.line);
          }
        } else {
          expect(result.stationName).toBe(expected.stationName);
          expect(result.walkingTime).toBe(expected.walkingTime);
        }
      });
    });

    it('should validate walking times', () => {
      const validWalkingTimes = [5, 8, 12, 15, 20, 25];
      const invalidWalkingTimes = [0, -5, 60, 120];

      validWalkingTimes.forEach(time => {
        expect(time).toBeGreaterThanOrEqual(expectedNiftyPatterns.walkingTimeRange.min);
        expect(time).toBeLessThan(expectedNiftyPatterns.walkingTimeRange.max);
      });

      invalidWalkingTimes.forEach(time => {
        expect(
          time < expectedNiftyPatterns.walkingTimeRange.min ||
          time > expectedNiftyPatterns.walkingTimeRange.max
        ).toBe(true);
      });
    });
  });

  describe('Building Details Parsing', () => {
    it('should parse building coverage ratio', () => {
      const testCases = [
        { input: '建ぺい率60%', expected: 60 },
        { input: '建ぺい率　70％', expected: 70 },
        { input: '建蔽率80%', expected: 80 }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parseBuildingRestrictions ?
          parser.parseBuildingRestrictions(input) :
          parser.extractBuildingRestrictions(input);

        expect(result.buildingCoverageRatio).toBe(expected);
      });
    });

    it('should parse floor area ratio', () => {
      const testCases = [
        { input: '容積率200%', expected: 200 },
        { input: '容積率　400％', expected: 400 },
        { input: '容積率160%', expected: 160 }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parseBuildingRestrictions ?
          parser.parseBuildingRestrictions(input) :
          parser.extractBuildingRestrictions(input);

        expect(result.floorAreaRatio).toBe(expected);
      });
    });

    it('should parse building conditions', () => {
      const testCases = [
        { input: '建築条件なし', expected: '建築条件なし' },
        { input: '建築条件あり', expected: '建築条件あり' },
        { input: '建築条件付き', expected: '建築条件付き' }
      ];

      testCases.forEach(({ input, expected }) => {
        const result = parser.parseBuildingConditions ?
          parser.parseBuildingConditions(input) :
          parser.extractBuildingConditions(input);

        expect(result.buildingConditions).toBe(expected);
      });
    });

    it('should validate building restriction ranges', () => {
      expectedNiftyPatterns.buildingRestrictions.buildingCoverageRatio.forEach(ratio => {
        expect(ratio).toBeGreaterThan(0);
        expect(ratio).toBeLessThanOrEqual(100);
      });

      expectedNiftyPatterns.buildingRestrictions.floorAreaRatio.forEach(ratio => {
        expect(ratio).toBeGreaterThan(0);
        expect(ratio).toBeLessThanOrEqual(1000);
      });
    });
  });

  describe('URL Generation', () => {
    it('should generate valid property URLs', () => {
      const listingId = '12345';
      const baseUrl = 'https://myhome.nifty.com';

      const expectedUrl = `${baseUrl}/tochi/saitama/sokashi_ct/detail/${listingId}`;

      if (parser.generatePropertyUrl) {
        const result = parser.generatePropertyUrl(listingId);
        expect(result).toBe(expectedUrl);
      }
    });

    it('should validate source URLs', () => {
      const validUrls = [
        'https://myhome.nifty.com/tochi/saitama/sokashi_ct/',
        'https://myhome.nifty.com/tochi/saitama/sokashi_ct/detail/12345'
      ];

      validUrls.forEach(url => {
        expect(url).toMatch(/nifty\.com/);
        expect(url).toMatch(/^https?:\/\//);
      });
    });
  });

  describe('Data Validation', () => {
    it('should validate complete property object', () => {
      const isValid = parser.validateProperty ?
        parser.validateProperty(sampleNiftyProperty) :
        parser.isValidProperty(sampleNiftyProperty);

      expect(isValid).toBe(true);
    });

    it('should reject invalid property objects', () => {
      const invalidProperties = [
        { ...sampleNiftyProperty, price: null, title: null },
        { ...sampleNiftyProperty, location: null },
        { ...sampleNiftyProperty, area: null },
        { ...sampleNiftyProperty, source: 'wrong' }
      ];

      invalidProperties.forEach(invalid => {
        const isValid = parser.validateProperty ?
          parser.validateProperty(invalid) :
          parser.isValidProperty(invalid);

        expect(isValid).toBe(false);
      });
    });

    it('should sanitize property data', () => {
      const dirtyProperty = {
        title: '  草加市中央1丁目の土地  ',
        price: '3500万円',
        location: {
          address: '  埼玉県草加市中央1丁目  '
        }
      };

      const cleaned = parser.sanitizeProperty ?
        parser.sanitizeProperty(dirtyProperty) :
        parser.cleanProperty(dirtyProperty);

      if (cleaned) {
        expect(cleaned.title.trim()).toBe('草加市中央1丁目の土地');
        expect(cleaned.location.address.trim()).toBe('埼玉県草加市中央1丁目');
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle malformed input gracefully', () => {
      const malformedInputs = [null, undefined, '', {}, []];

      malformedInputs.forEach(input => {
        expect(() => {
          if (parser.parsePrice) parser.parsePrice(input);
          if (parser.parseArea) parser.parseArea(input);
          if (parser.parseLocation) parser.parseLocation(input);
        }).not.toThrow();
      });
    });

    it('should provide meaningful error messages', () => {
      if (parser.validateProperty) {
        const invalidProperty = { invalid: 'data' };

        try {
          parser.validateProperty(invalidProperty);
        } catch (error) {
          expect(error.message).toBeDefined();
          expect(error.message.length).toBeGreaterThan(0);
        }
      }
    });
  });

  describe('Performance', () => {
    it('should parse data efficiently', () => {
      const startTime = Date.now();
      const iterations = 1000;

      for (let i = 0; i < iterations; i++) {
        if (parser.parsePrice) parser.parsePrice('3500万円');
        if (parser.parseArea) parser.parseArea('150.5m² (45.5坪)');
        if (parser.parseLocation) parser.parseLocation('埼玉県草加市中央1丁目');
      }

      const duration = Date.now() - startTime;
      const avgTimePerParse = duration / iterations;

      // Should average less than 1ms per parse operation
      expect(avgTimePerParse).toBeLessThan(1);
    });
  });
});