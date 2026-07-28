import { CHAT_MODEL, generateWithTimeout } from "./gemini.js";
import { getAmazonStockPrice, stockToolDeclaration } from "./stockTool.js";

const SYSTEM_INSTRUCTION = `You are a helpful assistant answering questions about Amazon using the provided document excerpts.
- Answer using the provided context chunks below, unless the question is about Amazon's current/live stock price, in which case use the get_amazon_stock_price tool.
- You may perform simple arithmetic (e.g. percentages, ratios, differences, sums) ONLY when every number the calculation needs is explicitly present in the context. When you do this, show the figures you used and label the result as a calculated value (e.g. "operating margin = operating income / net sales = ... = 6.4% (calculated from figures above)").
- If a figure the question asks for is not stated in the context AND cannot be derived from numbers that are in the context, say you don't have enough information in the document. Do not estimate, guess, or use outside knowledge to fill the gap.
- Be concise and factual. Cite figures exactly as they appear in the context, except for values you explicitly calculate as described above.`;

export async function answerQuestion(question, contextChunks) {
  const contextText = contextChunks
    .map((c, i) => `[Chunk ${i + 1}]\n${c.content}`)
    .join("\n\n");

  const contents = [
    {
      role: "user",
      parts: [
        {
          text: `${SYSTEM_INSTRUCTION}\n\nContext:\n${contextText}\n\nQuestion: ${question}`,
        },
      ],
    },
  ];

  const config = {
    tools: [{ functionDeclarations: [stockToolDeclaration] }],
  };

  let response = await generateWithTimeout({ model: CHAT_MODEL, contents, config });

  let toolUsed = null;

  if (response.functionCalls && response.functionCalls.length > 0) {
    const call = response.functionCalls[0];
    toolUsed = call.name;

    let toolResult;
    if (call.name === "get_amazon_stock_price") {
      toolResult = await getAmazonStockPrice();
    } else {
      toolResult = { error: `Unknown tool ${call.name}` };
    }

    // Append the model's ORIGINAL turn (not a hand-built one) so any thought_signature
    // Gemini attached to the functionCall part is preserved exactly as received -
    // Gemini 3+ models 400 if it's missing or reconstructed.
    contents.push(response.candidates[0].content);
    contents.push({
      role: "user",
      parts: [
        {
          functionResponse: {
            name: call.name,
            response: toolResult,
          },
        },
      ],
    });

    response = await generateWithTimeout({ model: CHAT_MODEL, contents, config });

    return { answer: response.text, toolUsed, toolResult };
  }

  return { answer: response.text, toolUsed: null, toolResult: null };
}
