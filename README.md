# Estate Scraper 2

A comprehensive estate scraping and analytics platform featuring a 3-tier architecture:
- **Backend**: Express.js API with MongoDB and Puppeteer/Playwright scraper.
- **Frontend**: React/Vite dashboard for analytics and management.
- **Database**: MongoDB for data persistence.

## Quick Start

### Prerequisites
- Node.js 18+
- Docker & Docker Compose

### Running the Project

1.  **Start MongoDB**:
    ```bash
    docker-compose up -d mongodb
    ```

2.  **Start Backend**:
    ```bash
    cd backend
    npm install
    npm run dev
    ```

3.  **Start Frontend**:
    ```bash
    cd frontend
    npm install
    npm run dev
    ```

## Documentation

- [AGENTS.md](AGENTS.md): Repository guidelines and structure.
- [CLAUDE.md](CLAUDE.md): Development commands and architecture overview.
