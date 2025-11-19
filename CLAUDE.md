# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

### Backend Development
```bash
cd backend
npm run dev          # Start backend in development mode with nodemon
npm start           # Start backend in production mode
npm test            # Run all tests
npm run test:watch  # Run tests in watch mode
npm run lint        # Run ESLint
npm run lint:fix    # Fix ESLint issues
npm run scrape      # Run scraper manually
npm run scrape:dev  # Run scraper in development mode with nodemon
```

### Frontend Development
```bash
cd frontend
npm run dev         # Start Vite development server
npm run build       # Build for production
npm run preview     # Preview production build
npm test           # Run tests with Vitest
npm run lint       # Run ESLint
npm run lint:fix   # Fix ESLint issues
```

### Docker Development
```bash
# Docker Development
docker-compose up -d mongodb            # Start MongoDB in background

# Direct MongoDB for local development
MONGODB_URI="mongodb://admin:password123@localhost:27017/estate_scraper?authSource=admin" PORT=5002 node src/server.js
```

## Architecture Overview

### System Components
This is a **3-tier web scraping and analytics platform** with the following architecture:

1. **Backend API Server** (`backend/`) - Express.js REST API with MongoDB
2. **Frontend Dashboard** (`frontend/`) - React/Vite analytics dashboard with Material-UI
3. **Background Scraper** (`scraper` service) - Separate containerized worker using Puppeteer/Playwright
4. **Database** - MongoDB with structured collections and validation schemas

### Key Architectural Patterns

#### Container Deployment
The application uses Docker only for the database:
- `mongodb`: Database with initialization scripts
- Backend, Frontend, and Scraper run locally via npm scripts

#### Backend Service Architecture
Located in `backend/src/`:
- **Server Entry**: `server.js` - Express app with middleware, routes, and graceful shutdown
- **Database Layer**: `config/database.js` - MongoDB connection with health checks
- **Models**: `models/` - Mongoose schemas for Properties, ScrapingSession, Analytics, JobConfig
- **Controllers**: `controllers/` - Business logic for properties, analytics, and scraper management
- **Services**: `services/` - Core business services:
  - `jobManager.js` - Job scheduling and management
  - `cacheService.js` - Data caching layer
  - `scraper/` - Web scraping engine with Puppeteer/Playwright
  - `analytics/` - Data analysis and trend calculation
- **Routes**: `routes/` - Express route definitions with API versioning
- **Middleware**: `middleware/` - Error handling and request processing

#### Data Flow Architecture
1. **Scraper Service** → Extracts property data → **MongoDB**
2. **API Server** → Serves data from MongoDB → **Frontend Dashboard**
3. **Job Manager** → Schedules and monitors scraping sessions
4. **Analytics Service** → Processes data for insights and trends

#### Database Schema Design
MongoDB collections with JSON Schema validation:
- `properties`: Property listings with location indexing (2dsphere)
- `scraping_sessions`: Track scraping job status and metadata
- `analytics`: Store computed insights and trends
- Indexes optimized for queries by date, location, and source

### Environment Configuration

#### Required Environment Variables
Copy `.env.example` to `.env` and configure:
- `MONGODB_URI`: Database connection string with auth
- `TARGET_WEBSITE_*`: Scraping target configuration
- `SCRAPER_*`: Rate limiting and concurrency settings
- `JWT_SECRET`: API authentication (if enabled)
- `REACT_APP_API_URL`: Frontend API endpoint

#### Service Dependencies
- **Backend** requires MongoDB running first
- **Frontend** requires backend API available
- **Scraper** requires MongoDB and can run independently
- All services communicate via internal Docker network

### Development Workflow Patterns

#### Local Development Setup
1. Start MongoDB: `docker-compose up -d mongodb`
2. Backend development: `cd backend && npm run dev`
3. Frontend development: `cd frontend && npm run dev`
4. Scraper testing: `cd backend && npm run scrape:dev`

#### Service Testing
- Backend includes health checks at `/health` and `/api/health/db`
- API documentation available at `/api` endpoint
- Dashboard UI available at `/dashboard` route
- All services log to console and files in production

#### Data Persistence
- MongoDB data persists in Docker volume `mongodb_data`
- Application logs mount to `./backend/logs` directory
- Database initialization runs automatically via `scripts/mongo-init.js`

### Technology Stack
- **Backend**: Node.js 18+, Express.js, Mongoose, Winston logging
- **Frontend**: React 18, Vite, Material-UI, Chart.js, React Query
- **Scraping**: Puppeteer, Playwright (dual support)
- **Database**: MongoDB 7.0 with geospatial indexing
- **Deployment**: Docker Compose (MongoDB only)
- **Testing**: Jest (backend), Vitest (frontend), Playwright (E2E)