# Repository Guidelines

## Project Structure & Module Organization
- `backend/`: Express API and scraper services in `src/`, Jest specs in `tests/`, config under `config/` and `services/`.
- `frontend/`: Vite + React dashboard in `src/` with feature folders (`components/`, `pages/`, `hooks/`); assets live in `public/`.
- `shared/`: Cross-service types (`types/`, `types.js`) consumed by both runtime and build steps.
- `scripts/`: Operational helpers like `mongo-init.js`; `docker-compose.yml` orchestrates MongoDB.

## Build, Test & Development Commands
```bash
cd backend   && npm install && npm run dev        # Express API with nodemon
cd backend   && npm test                          # Jest unit/integration suite
cd backend   && npm run scrape:dev                # Iteratively debug the scraper worker
cd frontend  && npm install && npm run dev        # Vite dev server on http://localhost:5173
cd frontend  && npm run build && npm run preview  # Production build + local preview
docker-compose up -d mongodb                       # Start MongoDB container
```

## Coding Style & Naming Conventions
- JavaScript/JSX with Node 18; keep indentation at 2 spaces and prefer `const` with arrow functions.
- Use descriptive folder-level entry points (e.g., `services/jobManager.js`) and PascalCase for React components under `src/components`.
- Run `npm run lint` / `npm run lint:fix` in each package before committing; ESLint rules enforce import order, unused vars, and React hooks discipline.

## Testing Guidelines
- Backend: Place Jest specs under `backend/tests` or `src/**/__tests__` using the `*.test.js` suffix; mock network/DB traffic with Supertest.
- Frontend: Use Vitest with Testing Library (`npm test`) and screen-driven assertions; co-locate specs next to the component under test.
- End-to-end smoke flows can leverage Playwright (`npx playwright test`) once selectors stabilise; record fixtures in `backend/tests/e2e`.

## Commit & Pull Request Guidelines
- History is currently empty; adopt Conventional Commits (`type(scope): summary`) so automation can classify changes. Example: `feat(scraper): throttle listing fetch`.
- Keep branches small, open PRs against `main`, and include scope overview, testing evidence (`npm test` output or screenshots), linked issues, and rollout notes.
- Request review once checks pass and resolve comments with follow-up commits (`fix:`) rather than force pushes.

## Environment & Security
- Copy `.env.example` to `.env`, tailoring MongoDB, scraper schedule, and API URLs; never commit secrets.
- Ensure MongoDB is running before the backend (`docker-compose up -d mongodb`), and watch `backend/logs` for runtime diagnostics.
