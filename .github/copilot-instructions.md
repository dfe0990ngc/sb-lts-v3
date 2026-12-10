# Copilot instructions

## Repository shape

- This is a React 18 + Vite 5 single-page application in `src/`.
- Directus 11 is the default backend and data model. The browser uses session-cookie authentication; mock API behavior is the offline fallback.
- `directus/` contains the shared REST client, idempotent schema migration, production/development seeds, Docker bootstrap, and the Directus frontend extension.
- `docker-compose.yml` and `Dockerfile` package the React build and Directus 11 in one container, with SQLite plus local uploads persisted under `data/`.

## Commands

```bash
npm install
npm run dev
npm run build
npm run preview
```

- `npm run dev` starts Vite on `http://localhost:3000`.
- `npm run build` is the frontend verification command.
- `npm run preview` serves the built app on port 3000.
- There is no configured test runner, lint script, or typecheck script.

Docker setup:

```bash
cp .env.example .env
docker compose up -d --build
```

The app is then at `http://localhost:8055/` and Directus Studio at `http://localhost:8055/admin`. Set `SEED_MODE=dev` only for local sample data.

Standalone Directus setup and seeding commands are documented in `docs/DIRECTUS_11_SETUP.md`:

```bash
DIRECTUS_URL=http://localhost:8055 DIRECTUS_TOKEN=... node directus/schema.mjs
DIRECTUS_URL=http://localhost:8055 DIRECTUS_TOKEN=... node directus/seed-production.mjs
DIRECTUS_URL=http://localhost:8055 DIRECTUS_TOKEN=... DEV_USER_PASSWORD=... node directus/seed-dev.mjs
```

The setup scripts require Node.js 20+ and use built-in `fetch`.

## Frontend architecture

- `src/main.jsx` installs `AuthProvider`, React Query, and `BrowserRouter`.
- `src/App.jsx` defines lazy-loaded routes and role guards. The Live Session and admin routes have additional role requirements.
- `src/api/client.js` is the API boundary: REST calls go to Directus unless `USE_MOCK` is enabled. Preserve this split when adding endpoints or file operations.
- `src/api/hooks.js` contains feature hooks and React Query cache invalidation. Reuse these hooks instead of placing query state directly in pages.
- `src/lib/resources.js` is the declarative source of truth for CRUD routes, navigation, fields, relation dropdowns, permissions, search fields, cards, and nested detail sections. Add a normal resource here before adding hand-written CRUD page code.
- `src/pages/CrudPage.jsx` renders the generated table/card/search/form UI from a resource definition.
- `src/auth/AuthContext.jsx` and `src/auth/guards.jsx` normalize Directus role names and enforce authentication/role access.
- `src/lib/workflow.js` mirrors the ordinance/resolution status state machine and role transitions; `src/api/client.js#advanceMeasure` performs the corresponding status update and audit/history writes.
- `src/lib/agendaSections.js`, `src/components/AgendaBuilder.jsx`, `src/components/SessionFlow.jsx`, `src/components/VotesPanel.jsx`, and `src/pages/LiveSession.jsx` implement agenda/session/roll-call behavior together.
- `src/lib/search.js` builds Directus multi-keyword filters. `src/pages/GlobalSearch.jsx` searches across measures and related collections.

## Environment modes

- Copy `.env.example` to `.env` for local work.
- `VITE_USE_MOCK=false` selects Directus. Its default is mock mode unless explicitly false.
- `VITE_DIRECTUS_URL` selects an external Directus URL; otherwise development uses `http://localhost:8055` and production uses same-origin paths.
- Directus authentication uses `mode: "session"` and `credentials: "include"`. When changing auth or CORS, keep same-origin/session-cookie behavior in mind.

## Data and document conventions

- Legislative data collections use the `lt_*` prefix. Relation fields frequently point to `lt_*` records or `directus_users`/`directus_files`.
- Directus nested fields use dotted projections such as `author.full_name`, and filters use Directus `_eq`, `_icontains`, and `_or` syntax.
- The measure workflow is type-sensitive: ordinances and resolutions have different allowed pipelines.
- Record creation of ordinances/resolutions assigns `ORD`, `RES`, or `PRO` reference numbers and uses `lt_numbering` counters.
- Status transitions must use `api.advanceMeasure` or update the mirrored workflow rules together, because transitions create `lt_measure_history`, optional movement logs, and notifications.
- PDF uploads must call `api.upload`; PDF text is extracted with `pdfjs-dist` through `src/lib/pdfText.js` and stored in `lt_documents.extracted_text` for search.
- Measure attachments are forced public, while standalone documents use `public`, `internal`, or `restricted` confidentiality. Do not weaken this resource-level behavior.
- Replacing an uploaded document archives the prior file in `lt_document_versions`; preserve this behavior in document edits.

## Directus setup conventions

- `directus/schema.mjs` is the source for collections, relations, roles, policies, and field configuration. Make backend schema changes there and keep the migration idempotent.
- The one-container entrypoint in `directus/docker-entrypoint.mjs` runs `npx directus bootstrap`, starts Directus, waits for `/server/health`, then applies schema and seed scripts.
- `seed-production.mjs` creates baseline configuration only and must remain safe for production. `seed-dev.mjs` creates demo users and sample records and must never be presented as production-safe.
