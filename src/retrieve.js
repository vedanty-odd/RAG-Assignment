import { pool } from "./db.js";
import { embedText, toVectorLiteral, ai, CHAT_MODEL } from "./gemini.js";

/**
 * Vector similarity search against pgvector.
 * pgvector's <=> operator is cosine DISTANCE (0 = identical, 2 = opposite),
 * so we convert to a similarity score in [0,1] for display: 1 - distance/2.
 */
export async function vectorSearch(question, topK = 12) {
  const queryEmbedding = await embedText(question, "RETRIEVAL_QUERY");
  const literal = toVectorLiteral(queryEmbedding);

  const { rows } = await pool.query(
    `SELECT id, content, chunk_index, source,
            (embedding <=> $1) AS distance
     FROM chunks
     ORDER BY embedding <=> $1
     LIMIT $2`,
    [literal, topK]
  );

  return rows.map((r) => ({
    id: r.id,
    content: r.content,
    chunkIndex: r.chunk_index,
    source: r.source,
    similarity: Number((1 - r.distance / 2).toFixed(4)),
  }));
}

/**
 * Ask Gemini to score how relevant each candidate chunk is to the question
 * (0-10), then keep the top N. This is a lightweight stand-in for a
 * dedicated cross-encoder reranker - no extra model/service required.
 */
export async function rerank(question, candidates, keepTop = 5) {
  if (candidates.length === 0) return [];

  const prompt = `You are scoring passages for relevance to a question, for a RAG system.
Question: "${question}"

For each passage below, give a relevance score from 0 (irrelevant) to 10 (directly answers the question).
Respond with ONLY a JSON array of numbers, one per passage, in the same order. No other text.

${candidates.map((c, i) => `Passage ${i}:\n${c.content}`).join("\n\n")}`;

  const response = await ai.models.generateContent({
    model: CHAT_MODEL,
    contents: prompt,
  });

  let scores;
  try {
    const text = response.text.trim().replace(/^```json\s*|```$/g, "");
    scores = JSON.parse(text);
  } catch (e) {
    console.warn("Rerank scoring failed to parse, falling back to vector order:", e.message);
    scores = candidates.map((_, i) => candidates.length - i); // preserve original order
  }

  const scored = candidates.map((c, i) => ({
    ...c,
    rerankScore: scores[i] ?? 0,
  }));

  scored.sort((a, b) => b.rerankScore - a.rerankScore);
  return scored.slice(0, keepTop);
}
