import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models";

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

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const email = req.nextUrl.searchParams.get("email");
    const user  = await User.findOne({ email });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    return NextResponse.json({
      eTokens:   user.eTokens,
      portfolio: user.portfolio,
      options:   user.options,
    });
  } catch (err) {
    console.error("[auth GET]", err);
    return NextResponse.json({ error: "Database connection failed" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await connectDB();
  } catch (err) {
    console.error("[auth POST] DB connect failed", err);
    return NextResponse.json({ error: "Database connection failed. Check MONGODB_URI in .env.local" }, { status: 500 });
  }

  const body     = await req.json();
  const { action } = body;

  try {
    if (action === "register") {
      const { name, email, password, branch, enrollment } = body;
      if (await User.findOne({ email }))
        return NextResponse.json({ error: "Email already registered" }, { status: 400 });
      const hashed = await bcrypt.hash(password, 10);
      const user   = await User.create({ name, email, password: hashed, branch, enrollment });
      return NextResponse.json({ success: true, user: safeUser(user) });
    }

    if (action === "login") {
      const { email, password } = body;
      const user = await User.findOne({ email });
      if (!user || !(await bcrypt.compare(password, user.password)))
        return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
      return NextResponse.json({ success: true, user: safeUser(user) });
    }

    if (action === "update") {
      const { email, name, branch, enrollment, currentPassword, newPassword } = body;
      const user = await User.findOne({ email });
      if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
      if (!(await bcrypt.compare(currentPassword, user.password)))
        return NextResponse.json({ error: "Current password is incorrect" }, { status: 401 });
      if (name)        user.name       = name;
      if (branch)      user.branch     = branch;
      if (enrollment)  user.enrollment = enrollment;
      if (newPassword) user.password   = await bcrypt.hash(newPassword, 10);
      await user.save();
      return NextResponse.json({ success: true, user: safeUser(user) });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    console.error("[auth POST]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
