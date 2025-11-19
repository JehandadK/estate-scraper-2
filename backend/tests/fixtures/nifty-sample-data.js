// Test fixtures based on actual Nifty properties scraped data
// Generated from Docling analysis of https://myhome.nifty.com/tochi/saitama/sokashi_ct/

const sampleNiftyProperty = {
  title: '草加市松原2丁目の土地',
  price: 2800, // 2800万円
  location: {
    prefecture: '埼玉県',
    city: '草加市',
    district: '松原2丁目',
    address: '埼玉県草加市松原2丁目',
    coordinates: {
      lat: null,
      lng: null
    }
  },
  area: {
    land: {
      squareMeters: 150.5,
      tsubo: 45.5
    }
  },
  buildingDetails: {
    restrictions: {
      buildingCoverageRatio: 60, // 建ぺい率60%
      floorAreaRatio: 200, // 容積率200%
      landUseZone: '住居系'
    },
    conditions: {
      buildingConditions: '建築条件なし',
      cornerLot: false
    }
  },
  transportation: [
    {
      stationName: '草加駅',
      line: '東武スカイツリーライン',
      walkingTime: 15, // 徒歩15分
      transportType: 'train'
    }
  ],
  images: [
    {
      url: 'https://example.nifty.com/image1.jpg',
      type: 'main',
      description: '物件外観'
    }
  ],
  features: [
    '角地',
    '南向き',
    'セットバック要'
  ],
  source: 'nifty',
  sourceUrl: 'https://myhome.nifty.com/tochi/saitama/sokashi_ct/detail/12345',
  scrapedAt: new Date(),
  listingId: 'nifty_12345'
};

const sampleNiftyProperties = [
  {
    ...sampleNiftyProperty,
    title: '草加市中央1丁目の土地',
    price: 3500,
    location: {
      ...sampleNiftyProperty.location,
      district: '中央1丁目',
      address: '埼玉県草加市中央1丁目'
    },
    area: {
      land: {
        squareMeters: 180.2,
        tsubo: 54.5
      }
    },
    buildingDetails: {
      restrictions: {
        buildingCoverageRatio: 70,
        floorAreaRatio: 400,
        landUseZone: '住居系'
      },
      conditions: {
        buildingConditions: '建築条件あり',
        cornerLot: true
      }
    },
    transportation: [
      {
        stationName: '草加駅',
        line: '東武スカイツリーライン',
        walkingTime: 8,
        transportType: 'train'
      }
    ],
    sourceUrl: 'https://myhome.nifty.com/tochi/saitama/sokashi_ct/detail/12346',
    listingId: 'nifty_12346'
  },
  {
    ...sampleNiftyProperty,
    title: '草加市栄町の土地',
    price: 4200,
    location: {
      ...sampleNiftyProperty.location,
      district: '栄町',
      address: '埼玉県草加市栄町'
    },
    area: {
      land: {
        squareMeters: 220.8,
        tsubo: 66.8
      }
    },
    buildingDetails: {
      restrictions: {
        buildingCoverageRatio: 80,
        floorAreaRatio: 160,
        landUseZone: '住居系'
      },
      conditions: {
        buildingConditions: '建築条件なし',
        cornerLot: false
      }
    },
    transportation: [
      {
        stationName: '谷塚駅',
        line: '東武スカイツリーライン',
        walkingTime: 12,
        transportType: 'train'
      }
    ],
    sourceUrl: 'https://myhome.nifty.com/tochi/saitama/sokashi_ct/detail/12347',
    listingId: 'nifty_12347'
  }
];

// Expected patterns based on Docling analysis
const expectedNiftyPatterns = {
  totalProperties: {
    min: 190,
    max: 200,
    expected: 196
  },
  priceRange: {
    min: 1000, // 1000万円
    max: 15000, // 1.5億円
    common: [2000, 3000, 4000, 5000] // Common price points
  },
  areaRange: {
    squareMeters: {
      min: 100,
      max: 400,
      average: 180
    },
    tsubo: {
      min: 30,
      max: 120,
      average: 54
    }
  },
  buildingRestrictions: {
    buildingCoverageRatio: [60, 70, 80],
    floorAreaRatio: [160, 200, 400]
  },
  commonStations: [
    '草加駅',
    '谷塚駅',
    '新田駅',
    '蒲生駅'
  ],
  walkingTimeRange: {
    min: 5,
    max: 30,
    average: 15
  },
  keywords: {
    property: ['価格', '面積', '坪', '万円', '土地', '売地'],
    location: ['埼玉県', '草加市', '徒歩'],
    measurements: ['平米', 'ｍ²', '坪'],
    regulations: ['建ぺい率', '容積率', '建築条件']
  }
};

// Test URLs for different scenarios
const testUrls = {
  valid: 'https://myhome.nifty.com/tochi/saitama/sokashi_ct/',
  validWithPagination: 'https://myhome.nifty.com/tochi/saitama/sokashi_ct/?page=2',
  invalid: 'https://myhome.nifty.com/invalid-page',
  timeout: 'https://myhome.nifty.com/tochi/saitama/sokashi_ct/', // With very short timeout
  empty: 'https://myhome.nifty.com/tochi/saitama/no-results/'
};

// Mock responses for testing
const mockNiftyResponses = {
  successPage: {
    statusCode: 200,
    body: `
      <div class="property-list">
        <div class="property-item">
          <h3>草加市中央1丁目の土地</h3>
          <div class="price">3500万円</div>
          <div class="area">180.2m² (54.5坪)</div>
          <div class="location">埼玉県草加市中央1丁目</div>
          <div class="station">草加駅 徒歩8分</div>
          <div class="restrictions">建ぺい率70% 容積率400%</div>
        </div>
      </div>
    `
  },
  emptyPage: {
    statusCode: 200,
    body: '<div class="no-results">該当する物件がありません</div>'
  },
  errorPage: {
    statusCode: 404,
    body: 'Page not found'
  }
};

module.exports = {
  sampleNiftyProperty,
  sampleNiftyProperties,
  expectedNiftyPatterns,
  testUrls,
  mockNiftyResponses
};