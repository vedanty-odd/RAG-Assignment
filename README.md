# Amazon Annual Report RAG

Node.js + Express backend, PostgreSQL + pgvector for storage/retrieval, Gemini (free tier)
for embeddings, reranking, and answering — with a tool-call to fetch Amazon's live stock price.

## Architecture

```
PDF -> pdf-parse -> chunker.js (chunks) -> gemini.js (embed) -> Postgres/pgvector
                                                                        |
question -> gemini.js (embed query) -> pgvector similarity search (top 12)
                                                                        |
                              retrieve.js: Gemini reranks top 12 -> top 5
                                                                        |
                     answer.js: Gemini answers from top 5 chunks,
                     can call get_amazon_stock_price tool if asked
                                                                        |
                                    server.js returns everything to the UI
```

The UI shows all candidate chunks with their pgvector similarity score, highlights
the ones that survived reranking (the ones actually sent to the LLM), and shows the
final answer — plus the stock price banner if that tool was invoked.

## 1. Install PostgreSQL + pgvector (macOS, no Docker)

```bash
brew install postgresql@16
brew services start postgresql@16

# pgvector extension
brew install pgvector
```

If `brew install pgvector` isn't available for your Postgres version, build from source instead:
```bash
git clone --branch v0.7.4 https://github.com/pgvector/pgvector.git
cd pgvector
make
make install   # may need: sudo make install
```

Create the database:
```bash
createdb amazon_rag
```

## 2. Get your API keys

- **Gemini**: https://aistudio.google.com/apikey — Gemini's free tier for text models has
  been discontinued, so this needs billing enabled on the Google Cloud project behind your
  key. Costs stay low with the defaults here: `gemini-embedding-001` ($0.15/1M tokens) for
  embeddings and `gemini-3.5-flash-lite` ($0.30 in / $2.50 out per 1M tokens) for
  answering/reranking — the cheapest currently-GA models for each job (older/cheaper
  generations like 2.5-flash-lite are now blocked for new API keys). A full ingest +
  a handful of test queries on a ~50-page report should run well under $1.
- **Alpha Vantage** (stock price): https://www.alphavantage.co/support/#api-key (free, instant)

## 3. Project setup

```bash
cd rag-assignment
npm install
cp .env.example .env
```

Edit `.env`:
```
DATABASE_URL=postgresql://localhost:5432/amazon_rag
GEMINI_API_KEY=your_key_here
ALPHA_VANTAGE_API_KEY=your_key_here
```
(If your local Postgres needs a user/password, use
`postgresql://user:password@localhost:5432/amazon_rag`.)

## 4. Create the schema

```bash
psql amazon_rag -f db/schema.sql
```

## 5. Ingest the Amazon annual report PDF

```bash
npm run ingest -- /path/to/Amazon-com-Inc-2023-Annual-Report.pdf
```

This extracts text, chunks it (~1000 chars, 150 overlap), embeds every chunk with
Gemini (`gemini-embedding-001`, 768-dim), and stores it in the `chunks` table.
Embeddings are batched 20-at-a-time to keep request count (and cost) down.

## 6. Run the server

```bash
npm start
```

Open **http://localhost:3000**. Type a question, hit Ask.

## 7. Try the sample questions

- "What was Amazon's total revenue in 2023?"
- "Where does Amazon generally invest its excess cash in?"
- "What was the year-over-year growth rate of AWS in 2023?"
- "How much revenue did Amazon's North America segment generate in 2023?"
- "What was Amazon's operating income in 2023, and what was the operating margin?"
- "What is Amazon's current stock price?" — this one triggers the `get_amazon_stock_price`
  tool call instead of (or alongside) document retrieval.

## Design notes / things to be ready to explain in the demo

- **Chunking**: paragraph-aware recursive splitter with overlap (`src/chunker.js`) so
  numbers/sentences aren't cut in half at chunk boundaries.
- **Vector search**: pgvector `<=>` cosine distance operator, ivfflat index, top 12 candidates.
- **Reranking**: rather than a separate cross-encoder model/service, Gemini itself scores
  each of the 12 candidates 0–10 for relevance to the question; top 5 are kept and sent
  to the answering call. This is the "choice of reranking algorithm" the assignment asks
  you to make a call on — swap in a real cross-encoder later if you want higher precision.
  All 12 are still shown in the UI with the LLM's rerank score.
  are shown, and the reranked ones actually sent to the LLM are highlighted.
- **Stock price**: implemented as a real Gemini function-calling tool
  (`src/stockTool.js` + `src/answer.js`), not a keyword `if` — the LLM decides whether
  the question needs it. Also exposed standalone at `GET /api/stock-price`.
- **Keeping cost low**: `gemini-embedding-001` and `gemini-3.5-flash-lite` are the cheapest
  currently-available Gemini models for their respective jobs (Google has been retiring
  older/cheaper generations for new API keys every few months, so double-check
  https://ai.google.dev/gemini-api/docs/models before assuming an older model ID still
  works); `embedBatch` batches 20 chunks per embedding request to cut call count further.

## Troubleshooting

- `extension "vector" is not available` → pgvector isn't installed/built for your Postgres
  version. Re-check step 1.
- `ECONNREFUSED` on ingest/start → Postgres isn't running (`brew services start postgresql@16`).
- 429 errors from Gemini → you've hit a rate limit for your billing tier; slow down (the
  ingest script already batches 20 chunks per request) or wait a minute and retry.
- 400/permission errors mentioning billing → the Gemini API key needs a Google Cloud
  project with billing enabled; text-model free tier no longer exists.
