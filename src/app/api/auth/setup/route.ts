import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/mongodb";
import { User } from "@/models/User";
import { Automation } from "@/models/Automation";
import { hashPassword } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { logActivity } from "@/lib/activity";

const setupSchema = z.object({
  email: z.string().email("Valid email is required."),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters long."),
});

export async function GET() {
  try {
    await connectDB();
    const count = await User.countDocuments();
    return NextResponse.json({ needsSetup: count === 0 });
  } catch (error) {
    console.error("Setup status error:", error);
    return NextResponse.json(
      { error: "Database connection failed." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for") ?? "unknown";
  const rl = checkRateLimit(`setup:${ip}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Try again later." },
      { status: 429 }
    );
  }

  try {
    await connectDB();

    const existingCount = await User.countDocuments();
    if (existingCount > 0) {
      return NextResponse.json(
        { error: "Initial admin setup has already been completed." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = setupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    await User.create({
      email: parsed.data.email,
      passwordHash,
      role: "admin",
    });

    // Ensure default Automation config document exists
    const autoCount = await Automation.countDocuments();
    if (autoCount === 0) {
      await Automation.create({});
    }

    await logActivity({
      action: "ADMIN_SETUP",
      description: `Initial administrator account created for ${parsed.data.email}`,
      status: "success",
    });

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error("Setup error:", error);
    return NextResponse.json(
      { error: "Failed to complete admin setup." },
      { status: 500 }
    );
  }
}