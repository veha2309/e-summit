import { NextRequest, NextResponse } from "next/server";

const SYMBOL_MAP: Record<string, string> = {
  "NSE:RELIANCE":    "RELIANCE.NS",
  "NSE:TCS":         "TCS.NS",
  "NSE:INFY":        "INFY.NS",
  "NSE:HDFCBANK":    "HDFCBANK.NS",
  "NSE:ICICIBANK":   "ICICIBANK.NS",
  "NSE:WIPRO":       "WIPRO.NS",
  "NSE:SBIN":        "SBIN.NS",
  "NSE:BAJFINANCE":  "BAJFINANCE.NS",
  "NSE:HINDUNILVR":  "HINDUNILVR.NS",
  "NSE:TATAMOTORS":  "TATAMOTORS.NS",
};

export async function GET(req: NextRequest) {
  const symbol = req.nextUrl.searchParams.get("symbol");
  if (!symbol) return NextResponse.json({ error: "No symbol" }, { status: 400 });

  const yfSymbol = SYMBOL_MAP[symbol] ?? symbol;

  // Quote
  const quoteRes = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${yfSymbol}?interval=1d&range=1d`,
    { cache: "no-store", headers: { "User-Agent": "Mozilla/5.0" } }
  );
  const quoteJson = await quoteRes.json();
  const meta = quoteJson?.chart?.result?.[0]?.meta ?? {};
  const quote = {
    c:  meta.regularMarketPrice ?? 0,
    pc: meta.previousClose ?? meta.chartPreviousClose ?? 0,
    o:  meta.regularMarketOpen ?? 0,
    h:  meta.regularMarketDayHigh ?? 0,
    l:  meta.regularMarketDayLow ?? 0,
    d:  (meta.regularMarketPrice ?? 0) - (meta.previousClose ?? meta.chartPreviousClose ?? 0),
    dp: meta.previousClose ? (((meta.regularMarketPrice ?? 0) - meta.previousClose) / meta.previousClose) * 100 : 0,
  };

  // Intraday chart — 1-min candles for today
  const chartRes = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${yfSymbol}?interval=5m&range=1d`,
    { cache: "no-store", headers: { "User-Agent": "Mozilla/5.0" } }
  );
  const chartJson = await chartRes.json();
  const result = chartJson?.chart?.result?.[0];
  const timestamps: number[] = result?.timestamp ?? [];
  const ohlc = result?.indicators?.quote?.[0] ?? {};
  const opens: number[] = ohlc.open ?? [];
  const highs: number[] = ohlc.high ?? [];
  const lows: number[] = ohlc.low ?? [];
  const closes: number[] = ohlc.close ?? [];

  const chartData = timestamps
    .map((t, i) => ({
      time: new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }),
      price: closes[i],
    }))
    .filter(p => p.price != null);

  const candleData = timestamps
    .map((t, i) => ({
      time: t,
      open:  opens[i],
      high:  highs[i],
      low:   lows[i],
      close: closes[i],
    }))
    .filter(c => c.open != null && c.high != null && c.low != null && c.close != null);

  return NextResponse.json({ quote, chartData, candleData });
}
