import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
dotenv.config();

import { vectorSearch, rerank } from "./retrieve.js";
import { answerQuestion } from "./answer.js";
import { getAmazonStockPrice } from "./stockTool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

const TOP_K = Number(process.env.TOP_K || 12);
const RERANK_KEEP = Number(process.env.RERANK_KEEP || 5);

app.post("/api/ask", async (req, res) => {
  try {
    const { question } = req.body;
    if (!question || !question.trim()) {
      return res.status(400).json({ error: "question is required" });
    }

    // 1. Retrieve candidate chunks via vector similarity
    const candidates = await vectorSearch(question, TOP_K);

    // 2. Rerank down to the chunks actually sent to the LLM
    const topChunks = await rerank(question, candidates, RERANK_KEEP);
    const usedIds = new Set(topChunks.map((c) => c.id));

    // 3. Generate the answer (LLM may also call the stock-price tool)
    const { answer, toolUsed, toolResult } = await answerQuestion(question, topChunks);

    // 4. Return everything the UI needs: all candidates with scores,
    //    which ones were actually used, and the final answer.
    res.json({
      question,
      answer,
      toolUsed,
      toolResult,
      chunks: candidates.map((c) => ({
        id: c.id,
        content: c.content,
        chunkIndex: c.chunkIndex,
        similarity: c.similarity,
        usedForAnswer: usedIds.has(c.id),
        rerankScore: topChunks.find((t) => t.id === c.id)?.rerankScore ?? null,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Standalone endpoint too, since the assignment calls it out as its own requirement
app.get("/api/stock-price", async (req, res) => {
  try {
    const result = await getAmazonStockPrice();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`RAG server running at http://localhost:${PORT}`);
});
