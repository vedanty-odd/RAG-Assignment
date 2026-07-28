-- Enable the pgvector extension (must be installed on the Postgres server first)
CREATE EXTENSION IF NOT EXISTS vector;

-- Drop and recreate for a clean start when you re-ingest
DROP TABLE IF EXISTS chunks;

CREATE TABLE chunks (
  id SERIAL PRIMARY KEY,
  content TEXT NOT NULL,
  embedding VECTOR(768) NOT NULL,   -- gemini-embedding-001, output_dimensionality=768
  chunk_index INT NOT NULL,
  source TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- NOTE: the ivfflat index on `embedding` is intentionally NOT created here.
-- IVFFlat builds its clusters by sampling whatever rows exist at CREATE INDEX
-- time - building it now, against an empty table, produces a permanently
-- low-recall index (Postgres will even warn you: "ivfflat index created with
-- little data ... This will cause low recall"), and pgvector does not
-- auto-rebuild it as rows are inserted afterward. ingest.js creates/rebuilds
-- this index itself, AFTER all chunks are loaded, to avoid that trap.
