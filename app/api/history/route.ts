import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Trade, OptionTrade } from "@/lib/models";

export async function GET(req: NextRequest) {
  await connectDB();
  const email = req.nextUrl.searchParams.get("email");
  if (!email) return NextResponse.json({ error: "No email" }, { status: 400 });

  const [trades, optionTrades] = await Promise.all([
    Trade.find({ email }).sort({ timestamp: -1 }).limit(100).lean(),
    OptionTrade.find({ email }).sort({ timestamp: -1 }).limit(100).lean(),
  ]);

  return NextResponse.json({ trades, optionTrades });
}
