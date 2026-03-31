import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User, Trade, OptionTrade } from "@/lib/models";

function safeUser(u: { name: string; email: string; branch: string; enrollment: string; eTokens: number; portfolio: unknown[]; options: unknown[] }) {
  return {
    name:       u.name,
    email:      u.email,
    branch:     u.branch,
    enrollment: u.enrollment,
    eTokens:    u.eTokens,
    portfolio:  u.portfolio,
    options:    u.options,
  };
}

export async function POST(req: NextRequest) {
  try {
    await connectDB();
  } catch (err) {
    console.error("[trade POST] DB connect failed", err);
    return NextResponse.json({ error: "Database connection failed. Check MONGODB_URI in .env.local" }, { status: 500 });
  }

  try {
    const body = await req.json();
    const user = await User.findOne({ email: body.email });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  const now = new Date();

  // ── Equity trade ────────────────────────────────────────────────────────────
  if (body.tradeType === "equity" || !body.tradeType) {
    const { action, symbol, amount, price } = body;
    if (!action || !symbol || !amount || amount <= 0 || !price)
      return NextResponse.json({ error: "Missing or invalid fields" }, { status: 400 });

    // price is the CURRENT market price sent from the client at the moment of trade
    const total = parseFloat((amount * price).toFixed(2));

    if (action === "buy") {
      if (user.eTokens < total)
        return NextResponse.json({ error: "Insufficient E-Tokens" }, { status: 400 });

      user.eTokens = parseFloat((user.eTokens - total).toFixed(2));

      const holding = user.portfolio.find((p: { symbol: string }) => p.symbol === symbol);
      if (holding) {
        // Weighted average buy price
        const prevTotal = holding.avgBuyPrice * holding.amount;
        holding.amount      += amount;
        holding.avgBuyPrice  = parseFloat(((prevTotal + price * amount) / holding.amount).toFixed(4));
      } else {
        user.portfolio.push({ symbol, amount, avgBuyPrice: price });
      }
    } else if (action === "sell") {
      const holding = user.portfolio.find((p: { symbol: string }) => p.symbol === symbol);
      if (!holding || holding.amount < amount)
        return NextResponse.json({ error: "Insufficient shares to sell" }, { status: 400 });

      // Sell at current market price (price param = live price at time of sell)
      user.eTokens = parseFloat((user.eTokens + total).toFixed(2));
      holding.amount -= amount;
      if (holding.amount === 0)
        user.portfolio = user.portfolio.filter((p: { symbol: string }) => p.symbol !== symbol);
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    await user.save();

    // Record trade with exact price and timestamp
    await Trade.create({ email: body.email, action, symbol, amount, price, total, timestamp: now });

    return NextResponse.json({ user: safeUser(user) });
  }

  // ── Option trade ────────────────────────────────────────────────────────────
  if (body.tradeType === "option") {
    const { action, contractSymbol, underlyingSymbol, optionType, strike, expiration, lots, premium } = body;
    if (!action || !contractSymbol || !lots || lots <= 0 || !premium)
      return NextResponse.json({ error: "Missing or invalid option fields" }, { status: 400 });

    // premium is the CURRENT market premium at time of trade
    const total = parseFloat((lots * premium).toFixed(2));

    if (action === "buy") {
      if (user.eTokens < total)
        return NextResponse.json({ error: "Insufficient E-Tokens" }, { status: 400 });
      user.eTokens = parseFloat((user.eTokens - total).toFixed(2));
      user.options.push({
        id: Date.now().toString(),
        contractSymbol, underlyingSymbol,
        type: optionType, strike, expiration,
        lots, premium, side: "buy",
        timestamp: now.toISOString(),
      });
    } else if (action === "sell") {
      const pos = user.options.find((o: { contractSymbol: string; side: string }) =>
        o.contractSymbol === contractSymbol && o.side === "buy"
      );
      if (!pos || pos.lots < lots)
        return NextResponse.json({ error: "Insufficient option lots to sell" }, { status: 400 });

      // Sell at current premium (live price at time of sell)
      user.eTokens = parseFloat((user.eTokens + total).toFixed(2));
      pos.lots -= lots;
      if (pos.lots === 0)
        user.options = user.options.filter((o: { id: string }) => o.id !== pos.id);
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    await user.save();

    // Record option trade with exact premium and timestamp
    await OptionTrade.create({
      email: body.email, action, contractSymbol, underlyingSymbol,
      optionType, strike, expiration, lots, premium, total, timestamp: now,
    });

    return NextResponse.json({ user: safeUser(user) });
  }

  return NextResponse.json({ error: "Invalid tradeType" }, { status: 400 });
  } catch (err) {
    console.error("[trade POST]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
