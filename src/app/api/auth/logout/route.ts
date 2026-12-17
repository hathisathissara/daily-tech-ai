import { NextResponse } from "next/server";
import { logActivity } from "@/lib/activity";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function POST() {
  const session = await getSessionUser();
  if (session) {
    await logActivity({
      action: "ADMIN_LOGOUT",
      description: "Administrator signed out.",
      status: "info",
      metadata: { userId: session.userId },
    });
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}