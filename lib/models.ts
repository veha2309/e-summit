import mongoose, { Schema, model, models, Document } from "mongoose";

// ── Trade (equity) ────────────────────────────────────────────────────────────
export interface ITrade extends Document {
  email:      string;
  action:     "buy" | "sell";
  symbol:     string;
  amount:     number;
  price:      number;       // actual market price at time of trade
  total:      number;       // amount * price
  timestamp:  Date;
}

const TradeSchema = new Schema<ITrade>({
  email:     { type: String, required: true, index: true },
  action:    { type: String, enum: ["buy", "sell"], required: true },
  symbol:    { type: String, required: true },
  amount:    { type: Number, required: true },
  price:     { type: Number, required: true },
  total:     { type: Number, required: true },
  timestamp: { type: Date,   default: () => new Date() },
});

// ── Option Trade ──────────────────────────────────────────────────────────────
export interface IOptionTrade extends Document {
  email:            string;
  action:           "buy" | "sell";
  contractSymbol:   string;
  underlyingSymbol: string;
  optionType:       "call" | "put";
  strike:           number;
  expiration:       number;
  lots:             number;
  premium:          number;   // actual premium at time of trade
  total:            number;   // lots * premium
  timestamp:        Date;
}

const OptionTradeSchema = new Schema<IOptionTrade>({
  email:            { type: String, required: true, index: true },
  action:           { type: String, enum: ["buy", "sell"], required: true },
  contractSymbol:   { type: String, required: true },
  underlyingSymbol: { type: String, required: true },
  optionType:       { type: String, enum: ["call", "put"], required: true },
  strike:           { type: Number, required: true },
  expiration:       { type: Number, required: true },
  lots:             { type: Number, required: true },
  premium:          { type: Number, required: true },
  total:            { type: Number, required: true },
  timestamp:        { type: Date,   default: () => new Date() },
});

// ── Portfolio holding (embedded in User) ──────────────────────────────────────
const PortfolioItemSchema = new Schema({
  symbol: { type: String, required: true },
  amount: { type: Number, required: true },
  avgBuyPrice: { type: Number, required: true },  // weighted avg buy price
}, { _id: false });

// ── Option position (embedded in User) ───────────────────────────────────────
const OptionPositionSchema = new Schema({
  id:               { type: String, required: true },
  contractSymbol:   { type: String, required: true },
  underlyingSymbol: { type: String, required: true },
  type:             { type: String, enum: ["call", "put"], required: true },
  strike:           { type: Number, required: true },
  expiration:       { type: Number, required: true },
  lots:             { type: Number, required: true },
  premium:          { type: Number, required: true },
  side:             { type: String, enum: ["buy", "sell"], required: true },
  timestamp:        { type: String, required: true },
}, { _id: false });

// ── User ──────────────────────────────────────────────────────────────────────
export interface IUser extends Document {
  name:       string;
  email:      string;
  password:   string;
  branch:     string;
  enrollment: string;
  eTokens:    number;
  portfolio:  { symbol: string; amount: number; avgBuyPrice: number }[];
  options:    {
    id: string; contractSymbol: string; underlyingSymbol: string;
    type: "call" | "put"; strike: number; expiration: number;
    lots: number; premium: number; side: "buy" | "sell"; timestamp: string;
  }[];
}

const UserSchema = new Schema<IUser>({
  name:       { type: String, required: true },
  email:      { type: String, required: true, unique: true, lowercase: true },
  password:   { type: String, required: true },
  branch:     { type: String, required: true },
  enrollment: { type: String, required: true },
  eTokens:    { type: Number, default: 10000 },
  portfolio:  { type: [PortfolioItemSchema], default: [] },
  options:    { type: [OptionPositionSchema], default: [] },
}, { timestamps: true });

export const User        = models.User        || model<IUser>("User", UserSchema, "userdata");
export const Trade       = models.Trade       || model<ITrade>("Trade", TradeSchema);
export const OptionTrade = models.OptionTrade || model<IOptionTrade>("OptionTrade", OptionTradeSchema);
