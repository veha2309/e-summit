import { NextRequest, NextResponse } from "next/server";

const NSE_SYMBOL_MAP: Record<string, string> = {
  "NSE:RELIANCE":   "RELIANCE",
  "NSE:TCS":        "TCS",
  "NSE:INFY":       "INFY",
  "NSE:HDFCBANK":   "HDFCBANK",
  "NSE:ICICIBANK":  "ICICIBANK",
  "NSE:WIPRO":      "WIPRO",
  "NSE:SBIN":       "SBIN",
  "NSE:BAJFINANCE": "BAJFINANCE",
  "NSE:HINDUNILVR": "HINDUNILVR",
  "NSE:TATAMOTORS": "TATAMOTORS",
};

const BROWSER_HEADERS = {
  "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.5",
  "Accept-Encoding": "gzip, deflate, br",
  "Connection":      "keep-alive",
};

// Session cookie cache (5 min TTL)
let cachedCookies = "";
let cookieExpiry  = 0;

type OptionsResult = { underlyingPrice: number; expiryDates: string[]; calls: unknown[]; puts: unknown[]; marketClosed: boolean };
const dataCache: Record<string, { data: OptionsResult; ts: number }> = {};

async function fetchWithTimeout(url: string, opts: RequestInit, ms = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getNSECookies(): Promise<string> {
  if (cachedCookies && Date.now() < cookieExpiry) return cachedCookies;

  const homeRes = await fetchWithTimeout("https://www.nseindia.com", {
    headers: { ...BROWSER_HEADERS, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Upgrade-Insecure-Requests": "1" },
    cache: "no-store",
  }, 12000);

  const setCookieHeader = homeRes.headers.getSetCookie?.() ?? [];
  const cookies = setCookieHeader.map((c: string) => c.split(";")[0]).filter(Boolean).join("; ");

  cachedCookies = cookies;
  cookieExpiry  = Date.now() + 5 * 60 * 1000;
  return cookies;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(r: any) {
  const strike: number = r.strikePrice;
  const expiry: string = r.expiryDate;
  const expTs = Math.floor(new Date(expiry).getTime() / 1000);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function mapSide(c: any, type: "CE" | "PE") {
    if (!c) return null;
    return {
      contractSymbol:    `${c.underlying ?? ""}-${expiry}-${strike}-${type}`,
      strike,
      expiration:        expTs,
      lastPrice:         c.lastPrice         ?? 0,
      bid:               c.bidprice          ?? 0,
      ask:               c.askPrice          ?? 0,
      change:            c.change            ?? 0,
      percentChange:     c.pChange           ?? 0,
      volume:            c.totalTradedVolume ?? 0,
      openInterest:      c.openInterest      ?? 0,
      impliedVolatility: c.impliedVolatility ? c.impliedVolatility / 100 : 0,
      inTheMoney:        c.inTheMoney === "True",
    };
  }

  return { ce: mapSide(r.CE, "CE"), pe: mapSide(r.PE, "PE") };
}

export async function GET(req: NextRequest) {
  const symbol      = req.nextUrl.searchParams.get("symbol");
  const expiryParam = req.nextUrl.searchParams.get("expiry");
  if (!symbol) return NextResponse.json({ error: "No symbol" }, { status: 400 });

  const nseSymbol = NSE_SYMBOL_MAP[symbol];
  if (!nseSymbol) return NextResponse.json({ error: "Symbol not supported" }, { status: 400 });

  const cacheKey = `${symbol}:${expiryParam ?? "default"}`;

  try {
    const cookies = await getNSECookies();

    const apiRes = await fetchWithTimeout(
      `https://www.nseindia.com/api/option-chain-equities?symbol=${nseSymbol}`,
      {
        headers: {
          ...BROWSER_HEADERS,
          "Accept":            "application/json, text/plain, */*",
          "Referer":           "https://www.nseindia.com/option-chain",
          "X-Requested-With":  "XMLHttpRequest",
          "Cookie":            cookies,
        },
        cache: "no-store",
      },
      12000
    );

    if (!apiRes.ok) {
      cachedCookies = ""; cookieExpiry = 0;
      throw new Error(`NSE returned ${apiRes.status}`);
    }

    const json = await apiRes.json();

    // NSE returns {} when market is closed — use last-known cache
    if (!json?.records?.data?.length) {
      const cached = dataCache[cacheKey];
      if (cached) return NextResponse.json({ ...cached.data, marketClosed: true });
      return NextResponse.json({ calls: [], puts: [], expiryDates: [], underlyingPrice: 0, marketClosed: true });
    }

    const records         = json.records;
    const underlyingPrice = records.underlyingValue ?? 0;
    const expiryDates     = records.expiryDates     ?? [];
    const allData         = records.data            ?? [];

    const targetExpiry = expiryParam ?? expiryDates[0];
    const filtered     = allData.filter((r: Record<string, unknown>) => r.expiryDate === targetExpiry);

    const calls: unknown[] = [];
    const puts:  unknown[] = [];
    for (const row of filtered) {
      const { ce, pe } = mapRow(row);
      if (ce) calls.push(ce);
      if (pe) puts.push(pe);
    }

    const result = { underlyingPrice, expiryDates, calls, puts, marketClosed: false };
    dataCache[cacheKey] = { data: result, ts: Date.now() };
    return NextResponse.json(result);

  } catch (err) {
    console.error("Options fetch error:", err);
    cachedCookies = ""; cookieExpiry = 0;

    // Return last-known data if available
    const cached = dataCache[cacheKey];
    if (cached) return NextResponse.json({ ...cached.data, marketClosed: true });

    return NextResponse.json({ calls: [], puts: [], expiryDates: [], underlyingPrice: 0, marketClosed: true });
  }
}
