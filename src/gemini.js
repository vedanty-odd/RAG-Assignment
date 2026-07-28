import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
dotenv.config();

if (!process.env.GEMINI_API_KEY) {
  console.warn(
    "WARNING: GEMINI_API_KEY is not set. Get a free key at https://aistudio.google.com/apikey"
  );
}

export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || "gemini-embedding-001";
// gemini-3.5-flash-lite is the cheapest currently-GA text model ($0.30 in / $2.50 out
// per 1M tokens). The 2.5 generation is now blocked for new API keys/projects, so don't
// go back to it even though it's technically cheaper on paper.
export const CHAT_MODEL = process.env.CHAT_MODEL || "gemini-3.5-flash-lite";
export const EMBEDDING_DIM = 768;

/**
 * Embed a single string. taskType differs for documents (being indexed)
 * vs queries (being searched) - Gemini's embedding model is tuned for this.
 */
export async function embedText(text, taskType = "RETRIEVAL_DOCUMENT") {
  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: text,
    config: { taskType, outputDimensionality: EMBEDDING_DIM },
  });
  return response.embeddings[0].values;
}

/**
 * Embed many strings in one call (Gemini batches automatically when you
 * pass an array). Falls back to sequential calls in small batches to stay
 * comfortably under free-tier payload limits.
 */
export async function embedBatch(texts, taskType = "RETRIEVAL_DOCUMENT", batchSize = 20) {
  const results = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: batch,
      config: { taskType, outputDimensionality: EMBEDDING_DIM },
    });
    results.push(...response.embeddings.map((e) => e.values));
    console.log(`  embedded ${Math.min(i + batchSize, texts.length)}/${texts.length} chunks`);
  }
  return results;
}

/**
 * Wraps ai.models.generateContent with a hard timeout. The SDK's own
 * config.httpOptions.timeout is currently broken for generateContent
 * (see googleapis/js-genai#1277), so we abort manually instead - without
 * this, a stuck network/proxy leaves the request hanging forever with
 * no error at all.
 */
export async function generateWithTimeout(params, timeoutMs = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await ai.models.generateContent({
      ...params,
      config: { ...(params.config || {}), abortSignal: controller.signal },
    });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(`Gemini request timed out after ${timeoutMs}ms (model: ${params.model})`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * pgvector expects a literal like "[0.1,0.2,0.3]"
 */
export function toVectorLiteral(embedding) {
  return `[${embedding.join(",")}]`;
}
