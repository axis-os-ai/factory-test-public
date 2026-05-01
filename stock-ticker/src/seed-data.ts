export interface StockSeed {
  symbol: string;
  companyName: string;
  initialPrice: number;
}

export const STOCK_SEEDS: readonly StockSeed[] = [
  { symbol: "AAPL", companyName: "Apple Inc.", initialPrice: 178.50 },
  { symbol: "GOOGL", companyName: "Alphabet Inc.", initialPrice: 141.80 },
  { symbol: "MSFT", companyName: "Microsoft Corporation", initialPrice: 415.20 },
  { symbol: "AMZN", companyName: "Amazon.com Inc.", initialPrice: 185.60 },
  { symbol: "TSLA", companyName: "Tesla Inc.", initialPrice: 245.30 },
  { symbol: "META", companyName: "Meta Platforms Inc.", initialPrice: 502.10 },
  { symbol: "NFLX", companyName: "Netflix Inc.", initialPrice: 628.75 },
  { symbol: "NVDA", companyName: "NVIDIA Corporation", initialPrice: 875.40 },
  { symbol: "JPM", companyName: "JPMorgan Chase & Co.", initialPrice: 198.90 },
  { symbol: "V", companyName: "Visa Inc.", initialPrice: 275.15 },
  { symbol: "UNH", companyName: "UnitedHealth Group Inc.", initialPrice: 521.60 },
  { symbol: "JNJ", companyName: "Johnson & Johnson", initialPrice: 152.35 },
] as const;