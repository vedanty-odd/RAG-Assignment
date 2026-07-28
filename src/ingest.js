import fs from "fs";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { pool } from "./db.js";
import { chunkText } from "./chunker.js";
import { embedBatch, toVectorLiteral } from "./gemini.js";

async function main() {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error("Usage: npm run ingest -- /path/to/document.pdf");
    process.exit(1);
  }
  if (!fs.existsSync(filePath)) {
    console.error(`File not found: ${filePath}`);
    process.exit(1);
  }

  console.log(`Reading ${filePath}...`);
  const dataBuffer = fs.readFileSync(filePath);
  const pdfData = await pdfParse(dataBuffer);
  console.log(`Extracted ${pdfData.text.length} characters from ${pdfData.numpages} pages.`);

  console.log("Chunking...");
  const chunks = chunkText(pdfData.text, { chunkSize: 1000, overlap: 150 });
  console.log(`Created ${chunks.length} chunks.`);

  console.log("Embedding chunks via Gemini...");
  const embeddings = await embedBatch(chunks, "RETRIEVAL_DOCUMENT");

  console.log("Clearing old data and inserting into Postgres...");
  const client = await pool.connect();
  try {
    await client.query("DELETE FROM chunks");
    for (let i = 0; i < chunks.length; i++) {
      await client.query(
        `INSERT INTO chunks (content, embedding, chunk_index, source) VALUES ($1, $2, $3, $4)`,
        [chunks[i], toVectorLiteral(embeddings[i]), i, filePath.split("/").pop()]
      );
    }

    // Build the ivfflat index AFTER data is loaded, not before. IVFFlat samples
    // existing rows to build its clusters at CREATE INDEX time - building it
    // against an empty table (e.g. from schema.sql) gives permanently low
    // recall, since pgvector never auto-rebuilds it as rows are added later.
    console.log("Building similarity search index...");
    await client.query("DROP INDEX IF EXISTS chunks_embedding_idx");
    // sqrt(rows) is pgvector's own suggested starting point for smaller
    // tables (their docs recommend rows/1000 once you're past ~1M rows).
    const lists = Math.max(1, Math.round(Math.sqrt(chunks.length)));
    await client.query(
      `CREATE INDEX chunks_embedding_idx ON chunks
       USING ivfflat (embedding vector_cosine_ops) WITH (lists = ${lists})`
    );
    console.log(`Index built with lists=${lists} (based on ${chunks.length} rows).`);
  } finally {
    client.release();
  }

  console.log(`Done. Ingested ${chunks.length} chunks into the "chunks" table.`);
  await pool.end();
}

main().catch((err) => {
  console.error("Ingestion failed:", err);
  process.exit(1);
});
