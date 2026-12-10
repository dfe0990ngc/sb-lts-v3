-- SB Legislative Tracking System - SQLite Indexes
-- Safe to run repeatedly (IF NOT EXISTS).
-- Used automatically by Docker entrypoint or manually via:
--   docker compose exec sb-lts node /directus/sb-setup/apply-indexes.mjs
--   sqlite3 ./data/database/data.db < directus/indexes.sqlite.sql

CREATE INDEX IF NOT EXISTS idx_lt_measures_date_filed
  ON lt_measures (date_filed DESC);

CREATE INDEX IF NOT EXISTS idx_lt_measures_status_type
  ON lt_measures (status, type, priority);

CREATE INDEX IF NOT EXISTS idx_lt_measures_author
  ON lt_measures (author);

CREATE INDEX IF NOT EXISTS idx_lt_measures_ref
  ON lt_measures (reference_no);

CREATE INDEX IF NOT EXISTS idx_lt_measure_history_measure
  ON lt_measure_history (measure, acted_at DESC);

CREATE INDEX IF NOT EXISTS idx_lt_documents_filters
  ON lt_documents (doc_type, confidentiality, is_current);

CREATE INDEX IF NOT EXISTS idx_lt_documents_measure_session
  ON lt_documents (measure, session);

CREATE INDEX IF NOT EXISTS idx_lt_doc_movements_measure
  ON lt_document_movements (measure, date_out DESC);

CREATE INDEX IF NOT EXISTS idx_lt_referrals_status_committee
  ON lt_referrals (status, committee, date_due);

CREATE INDEX IF NOT EXISTS idx_lt_agenda_items_session_order
  ON lt_agenda_items (session, order_no);

CREATE INDEX IF NOT EXISTS idx_lt_sessions_date
  ON lt_sessions (date DESC);

-- Prevent duplicate roll-call votes per measure + session + reading + member
CREATE UNIQUE INDEX IF NOT EXISTS uq_lt_votes_sheet
  ON lt_votes (measure, session, reading_no, member);
