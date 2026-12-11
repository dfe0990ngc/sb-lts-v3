# Directus 11 Migration, Setup & Seeding Guide

This guide covers both the **one-time single-container Docker Compose setup** (bundling the React frontend inside Directus 11 with persistent `./data/`) and standalone external Directus 11 setup.

---

## 0. One-Time Setup via Docker Compose (Recommended)

The root `docker-compose.yml` and `Dockerfile` run **Directus 11 + the built React frontend** alongside **PostgreSQL 16**, all persisted inside `./data/`:

- **Persistent PostgreSQL Database**: `./data/postgres/` (mapped to `/var/lib/postgresql/data`)
- **Persistent Uploads**: `./data/uploads/` (mapped to `/directus/uploads` for PDFs and member avatars)
- **Automatic One-Time Bootstrap**: On startup, `directus/docker-entrypoint.mjs` bootstraps Directus, creates all `lt_*` collections/relations/roles/policies, runs `seed-production.mjs` (or `seed-dev.mjs` if `SEED_MODE=dev`), and applies PostgreSQL performance & `pg_trgm` indexes (`directus/indexes.postgres.sql`).

```bash
cp .env.example .env
# Edit .env to set strong POSTGRES_PASSWORD, DIRECTUS_KEY, DIRECTUS_SECRET, ADMIN_EMAIL, and ADMIN_PASSWORD
docker compose up -d --build
```

- **SB Legislative App**: `http://localhost:8055/`
- **Directus Data Studio**: `http://localhost:8055/admin`

For development sample data inside Docker, set `SEED_MODE=dev` in `.env` before starting.

### Live Frontend Dev Mode (Auto-Preview on `http://localhost:3000`)
To edit React files and preview changes live while using the Dockerized Directus + PostgreSQL backend:
1. Set `VITE_USE_MOCK=false`, `VITE_DIRECTUS_URL=http://localhost:8055` (or your `APP_PORT`), `CORS_ENABLED=true`, `CORS_ORIGIN=http://localhost:3000`, and `CORS_CREDENTIALS=true` in `.env`.
2. Ensure Docker is up (`docker compose up -d`) so the container picks up the CORS env vars.
3. Run `npm run dev` and open `http://localhost:3000`.

---

## 1. Standalone Prerequisites

- **Node.js 20+** (built-in `fetch`, zero extra script dependencies)
- **Directus 11** connected to PostgreSQL (recommended) or SQLite/MySQL
- Same-site hosting or reverse proxy (Nginx/Caddy) so session cookies and `/assets/:id` PDF previews work cleanly inside the app iframe

---

## 2. Directus 11 Environment Variables

In your Directus server `.env`, configure session-cookie authentication, CORS, and image transforms (used for member avatars):

```env
PUBLIC_URL="https://sb-lts.your-lgu.gov.ph"

# Required for session-cookie auth (POST /auth/login { mode: "session" })
AUTH_LOCAL_DRIVER="local"
SESSION_COOKIE_TTL="1d"
SESSION_COOKIE_SAME_SITE="Lax"
SESSION_COOKIE_SECURE="true"        # set "false" only on plain http://localhost

# CORS (if React app and Directus are on different ports/subdomains during dev)
CORS_ENABLED="true"
CORS_ORIGIN="http://localhost:3000"
CORS_CREDENTIALS="true"

# File & image asset settings (PDF documents + Member avatars)
STORAGE_LOCATIONS="local"
STORAGE_LOCAL_ROOT="./uploads"
ASSETS_TRANSFORM_MAX_CONCURRENT="4"
ASSETS_TRANSFORM_IMAGE_MAX_DIMENSION="4000"
```

In the frontend `.env` (copied from `.env.example`):

```env
VITE_DIRECTUS_URL="https://sb-lts.your-lgu.gov.ph"   # or http://localhost:8055 in dev
VITE_USE_MOCK="false"
```

---

## 3. Schema Migration (Collections, Relations, Roles & Policies)

Run the idempotent migration script against your Directus 11 instance using an Administrator static token (or `DIRECTUS_ADMIN_EMAIL` + `DIRECTUS_ADMIN_PASSWORD`):

```bash
DIRECTUS_URL="http://localhost:8055" \
DIRECTUS_TOKEN="your-admin-static-token" \
node directus/schema.mjs
```

### What `directus/schema.mjs` creates
1. **29 `lt_*` Collections**:
   - Core workflow: `lt_measures` (with SP Review fields: `date_sp_transmitted`, `sp_review_due`, `date_sp_reviewed`, `sp_resolution_no`, `sp_action`), `lt_measure_history`, `lt_numbering`, `lt_statuses`
   - Members & Committees: `lt_members` (including `avatar` M2O -> `directus_files`), `lt_terms`, `lt_member_terms`, `lt_committees`, `lt_committee_members`
   - Sessions & Voting: `lt_sessions`, `lt_agenda_items`, `lt_attendance`, `lt_measure_readings`, `lt_votes`
   - Documents & Chain of Custody: `lt_documents` (`file` M2O -> `directus_files`, `extracted_text`), `lt_document_versions`, `lt_document_movements`
   - Operations & Admin: `lt_referrals`, `lt_measure_relations`, `lt_tasks`, `lt_events`, `lt_barangays`, `lt_barangay_submissions`, `lt_ngo_applications`, `lt_comments`, `lt_watchlist`, `lt_backup_logs`, `lt_document_types`, `lt_settings` (singleton)
2. **All M2O Relations** in `directus_relations` so nested queries (`author.full_name`, `author.avatar`, `measure.reference_no`, `chair.full_name`, `barangay.name`) and full-text multi-keyword filters work out of the box.
3. **Directus 11 Roles & Policies**:
   - Roles: `Secretariat`, `Presiding Officer`, `Member`, `Committee Chair`, `Auditor`, `Visitor`
   - Policies enforcing:
     - `directus_files` read + create for PDFs and member avatar uploads
     - `lt_measure_history` append-only (`create` + `read`, no `update`/`delete`)
     - `lt_measures` visibility (drafts restricted to author + Secretariat/Admin)
     - `lt_documents` confidentiality (`public` only for Visitors; non-`restricted` for Members/Chairs/Auditors)

---

## 4. Database Indexing (For Large Measure & Document Counts)

As `lt_measures` and `lt_documents` grow to thousands of records, add indexes so paginated Legislative Tracker queries, multi-keyword searches, and vote roll-calls stay fast.

### Option A: Docker Compose (Automatic PostgreSQL Indexing)
When using `docker compose up -d --build`, `directus/docker-entrypoint.mjs` automatically applies `directus/indexes.postgres.sql` (including `CREATE EXTENSION IF NOT EXISTS pg_trgm` and GIN trigram search indexes) after schema creation and seeding. To re-apply manually anytime:

```bash
docker compose exec sb-lts node /directus/sb-setup/apply-indexes.mjs
```

Or via `psql` inside the PostgreSQL container:

```bash
docker compose exec -T postgres psql -U directus -d directus < directus/indexes.postgres.sql
```

### Option B: Standalone PostgreSQL
Run `directus/indexes.postgres.sql` using `psql` (or pgAdmin / DBeaver):

```bash
psql "postgresql://USER:PASSWORD@HOST:5432/DB_NAME" -f directus/indexes.postgres.sql
```

### Option C: SQLite (If using `DB_CLIENT=sqlite3`)
Run `directus/indexes.sqlite.sql` (standard B-tree indexes only):

```bash
sqlite3 ./data/database/data.db < directus/indexes.sqlite.sql
```

---

## 5. Seeding Options

### Option A: Clean Seed for Production
Seeds **only** baseline configuration (`lt_settings`), workflow statuses (`lt_statuses`), document categories (`lt_document_types`), active legislative term (`lt_terms`), and initial yearly `lt_numbering` counters (`0`). Contains **no demo users or sample records**.

```bash
DIRECTUS_URL="https://sb-lts.your-lgu.gov.ph" \
DIRECTUS_TOKEN="your-admin-static-token" \
LGU_NAME="Municipality of Sta. Cruz" \
PROVINCE="Davao del Sur" \
TERM_NAME="2025–2028" \
TERM_START="2025-06-30" \
TERM_END="2028-06-30" \
node directus/seed-production.mjs
```

After running the clean production seed:
1. Log into the app as your Directus Administrator.
2. Go to **Administration → Users** to create Secretariat, Presiding Officer, SB Member, Committee Chair, and Auditor accounts (enabling auto-creation of linked `lt_members` profiles).
3. Go to **Records → Members** to upload member avatars, set notice salutations (`Sir` / `Ma'am`), and record past terms.
4. Go to **Records → Barangays** and **Operations → Committees** to populate your LGU's barangays and standing committees.

### Option B: Sample Data Seed for Development
Runs the clean baseline and populates `@stacruz-sis.site` demo accounts, 12 SB members, committees, sessions (`67` & `68`), agenda items, sample ordinances/resolutions (including `sp_review`), referrals, document movement logs, and calendar events. **Never run in production.**

```bash
DIRECTUS_URL="http://localhost:8055" \
DIRECTUS_TOKEN="your-admin-static-token" \
DEV_USER_PASSWORD="your-dev-password" \
node directus/seed-dev.mjs
```

---

## 6. Directus 11 File & Avatar Uploads Checklist

- **PDF Uploads** (`lt_documents.file`, `lt_document_versions.file`): Uploaded via `POST /files` (`multipart/form-data`). PDF text is extracted client-side via `pdfjs-dist` into `lt_documents.extracted_text` so Global Search and Document Library full-text keyword search can query inside uploaded PDFs.
- **Member Avatars** (`lt_members.avatar`): Uploaded via `POST /files` (`PNG`, `JPG`, `WebP`, `GIF`) and rendered via Directus image transforms (`/assets/<file-id>?width=160&height=160&fit=cover&quality=80`). Ensure the user's policy includes `read` and `create` on `directus_files`.
