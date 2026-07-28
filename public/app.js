const form = document.getElementById("ask-form");
const questionInput = document.getElementById("question");
const askBtn = document.getElementById("ask-btn");
const statusEl = document.getElementById("status");
const stockBanner = document.getElementById("stock-banner");
const answerSection = document.getElementById("answer-section");
const answerText = document.getElementById("answer-text");
const chunksSection = document.getElementById("chunks-section");
const chunksList = document.getElementById("chunks-list");

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const question = questionInput.value.trim();
  if (!question) return;

  askBtn.disabled = true;
  statusEl.textContent = "Retrieving chunks, reranking, and generating answer...";
  stockBanner.classList.add("hidden");
  answerSection.classList.add("hidden");
  chunksSection.classList.add("hidden");
  chunksList.innerHTML = "";

  try {
    const res = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    const data = await res.json();

    if (!res.ok) {
      statusEl.textContent = `Error: ${data.error || "unknown error"}`;
      return;
    }

    statusEl.textContent = "";

    if (data.toolUsed === "get_amazon_stock_price" && data.toolResult) {
      const r = data.toolResult;
      stockBanner.classList.remove("hidden");
      stockBanner.textContent = r.error
        ? `Stock tool error: ${r.error}`
        : `📈 Tool call used: AMZN latest price is $${r.price} (${r.change >= 0 ? "+" : ""}${r.change}, ${r.changePercent}) as of ${r.tradingDay}`;
    }

    answerSection.classList.remove("hidden");
    answerText.textContent = data.answer;

    if (data.chunks && data.chunks.length > 0) {
      chunksSection.classList.remove("hidden");
      data.chunks
        .slice()
        .sort((a, b) => b.similarity - a.similarity)
        .forEach((c) => {
          const div = document.createElement("div");
          div.className = "chunk" + (c.usedForAnswer ? " used" : "");
          div.innerHTML = `
            <div class="chunk-meta">
              <span class="badge ${c.usedForAnswer ? "used" : ""}">${c.usedForAnswer ? "USED" : "candidate"}</span>
              <span>chunk #${c.chunkIndex}</span>
              <span>similarity: ${c.similarity}</span>
              ${c.rerankScore !== null ? `<span>rerank score: ${c.rerankScore}/10</span>` : ""}
            </div>
            <div class="chunk-content"></div>
          `;
          div.querySelector(".chunk-content").textContent = c.content;
          chunksList.appendChild(div);
        });
    }
  } catch (err) {
    statusEl.textContent = `Request failed: ${err.message}`;
  } finally {
    askBtn.disabled = false;
  }
});
