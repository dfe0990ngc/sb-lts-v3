# SB Legislative Tracking System (React + Directus 11)

Philippine Municipal Sangguniang Bayan legislative tracking system supporting end-to-end ordinance & resolution workflows (Filing through Sangguniang Panlalawigan Review & Effectivity), Live Session management, printable per-member Notice of Session letters, Document Movement Logs, member avatars, multi-keyword full-text advance search, and Directus 11 integration.

## Quick Start (Offline Mock Mode)

```bash
npm install
cp .env.example .env
npm run dev
```

Demo logins (password `demo1234` in mock mode):
`admin@stacruz-sis.site`, `secretariat@stacruz-sis.site`, `vice@stacruz-sis.site` (Presiding Officer), `member@stacruz-sis.site`, `chair@stacruz-sis.site`, `auditor@stacruz-sis.site`, `visitor@stacruz-sis.site`.

## One-Time Docker Setup (Directus 11 + Frontend + PostgreSQL)

Run Directus 11 (bundling the built React frontend) alongside PostgreSQL 16 with persistent storage under `./data/` (`./data/postgres` and `./data/uploads`):

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, DIRECTUS_KEY, DIRECTUS_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD in .env
docker compose up -d --build
```

- **App URL**: `http://localhost:8055/`
- **Directus Admin Studio**: `http://localhost:8055/admin`
- Automatically provisions all `lt_*` collections, relations, roles, policies, PostgreSQL `pg_trgm` indexes, and seeds clean production defaults on first startup (set `SEED_MODE=dev` in `.env` for sample data).

## Standalone Directus 11 Setup & Seeding

See **[docs/DIRECTUS_11_SETUP.md](docs/DIRECTUS_11_SETUP.md)** for full instructions on standalone Directus 11, PostgreSQL search indexes, file/avatar uploads, and seeding:

```bash
# 1. Provision collections, relations, roles & Directus 11 policies
DIRECTUS_URL=http://localhost:8055 DIRECTUS_TOKEN=... node directus/schema.mjs

# 2a. Clean production seed (settings, statuses, document types, active term, numbering)
DIRECTUS_URL=http://localhost:8055 DIRECTUS_TOKEN=... node directus/seed-production.mjs

# 2b. Development sample seed (never run in production)
DIRECTUS_URL=http://localhost:8055 DIRECTUS_TOKEN=... DEV_USER_PASSWORD=... node directus/seed-dev.mjs
```

Set `VITE_USE_MOCK=false` and `VITE_DIRECTUS_URL=...` in `.env` when connecting to standalone Directus 11.

## Key Features
- **Workflow & SP Review**: Tracks drafts, filing, Secretariat review, 1st/2nd/3rd reading, Mayor transmittal/signing/veto, mandatory 30-day Sangguniang Panlalawigan (SP) Review under RA 7160 Sec. 56, posting/publication, and effectivity.
- **Live Session Mode & Printable Notice**: Quorum calculation (including Ex-Officio ABC & SK), inline roll-call voting, committee referrals, floor items, drag-to-nest agenda items, and nested items in Sta. Cruz formatted individual/batch Notice of Session PDFs.
- **Document Library & Chain of Custody**: PDF uploads to Directus 11 `/files` with automatic client-side text extraction (`pdfjs-dist`), version archiving, and `lt_document_movements` tracking.
- **Member Avatars**: Image uploads on `lt_members.avatar` via Directus 11 `/files` and `/assets/:id` image transforms, displayed in member cards, profiles, legislative tracker, measure detail, roll-call attendance, and vote sheets.
- **Global Advance Search & Searchable Dropdowns**: Multi-keyword AND-logic full-text search across measures, PDF text, sessions, agenda items, committees, members, barangay reviews, and document movements, plus searchable relation dropdowns system-wide.
- **Paginated Legislative Tracker & Timed Calendar**: Lean field projections, multi-filter toolbar (type, status, priority, year, author), configurable page sizes, paginated Board view, and chronological event/session times on the Calendar.

## Paperless-ngx Document Import

The importer in `scripts/import_paperless_documents.py` imports all Paperless-ngx documents into `lt_documents` when a matching record is not already present. It does not filter by tag, update existing records, or delete any Directus records, so documents uploaded directly to Directus are retained. Run the Directus schema migration first to add the Paperless tracking fields.

```bash
python -m pip install -r scripts/requirements-import.txt
cp .env.example .env
# Set PAPERLESS_API_TOKEN and DIRECTUS_TOKEN in .env
DIRECTUS_URL=http://localhost:8058 DIRECTUS_TOKEN=... node directus/schema.mjs
python scripts/import_paperless_documents.py --dry-run
python scripts/import_paperless_documents.py
```

The script maps:

- `created` to `document_date`
- `content` to `extracted_text`
- the downloaded PDF to `file`
- Paperless author metadata to `document_author`
- `title` to `title`
- Ordinance and Resolution document types to `signed_ordinance` and `signed_resolution`; unrecognized types are imported as `other`

Progress is displayed during import. The state file at `scripts/.paperless-import-state.json` retains Paperless-to-Directus IDs across runs.
