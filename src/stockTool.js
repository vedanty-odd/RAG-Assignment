import dotenv from "dotenv";
dotenv.config();

/**
 * Fetches the current Amazon (AMZN) stock price.
 * Uses Alpha Vantage's free GLOBAL_QUOTE endpoint by default.
 * Get a free key at https://www.alphavantage.co/support/#api-key
 *
 * If your team gave you a different stock API, this is the only file
 * you need to change - keep the return shape the same.
 */
export async function getAmazonStockPrice() {
  const apiKey = process.env.ALPHA_VANTAGE_API_KEY;
  if (!apiKey) {
    return { error: "ALPHA_VANTAGE_API_KEY is not set in .env" };
  }

  const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=AMZN&apikey=${apiKey}`;

  const res = await fetch(url);
  const data = await res.json();
  const quote = data["Global Quote"];

  if (!quote || !quote["05. price"]) {
    return { error: "Could not fetch stock price", raw: data };
  }

  return {
    symbol: quote["01. symbol"],
    price: parseFloat(quote["05. price"]),
    change: parseFloat(quote["09. change"]),
    changePercent: quote["10. change percent"],
    tradingDay: quote["07. latest trading day"],
  };
}

// Gemini function-calling declaration for this tool
export const stockToolDeclaration = {
  name: "get_amazon_stock_price",
  description: "Fetches Amazon's (AMZN) current/latest stock price from a live market data API.",
  parameters: {
    type: "OBJECT",
    properties: {},
  },
};
