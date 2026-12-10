-- SB Legislative Tracking System - PostgreSQL Indexes
-- Safe to run repeatedly (IF NOT EXISTS).
-- Usage:
--   psql "postgresql://USER:PASSWORD@HOST:5432/DB_NAME" -f directus/indexes.postgres.sql

CREATE INDEX IF NOT EXISTS idx_lt_measures_date_filed
  ON lt_measures (date_filed DESC);

CREATE INDEX IF NOT EXISTS idx_lt_measures_status_type
  ON lt_measures (status, type, priority);

CREATE INDEX IF NOT EXISTS idx_lt_measures_author
  ON lt_measures (author);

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

-- PostgreSQL trigram indexes for fast multi-keyword ILIKE (_icontains) search
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_lt_measures_title_trgm
  ON lt_measures USING gin (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_lt_measures_ref_trgm
  ON lt_measures USING gin (reference_no gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_lt_documents_text_trgm
  ON lt_documents USING gin (extracted_text gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_lt_documents_title_trgm
  ON lt_documents USING gin (title gin_trgm_ops);
