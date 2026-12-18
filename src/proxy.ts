import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

const SESSION_COOKIE_NAME = "daily_tech_session";
const DASHBOARD_PATH = "/dashboard";

const AUTH_ENTRY_PATHS = ["/login", "/setup"];
const PUBLIC_PAGE_PATHS = [
  ...AUTH_ENTRY_PATHS,
  "/privacy-policy",
  "/terms",
  "/data-deletion",
];
const PUBLIC_API_PATHS = [
  "/api/auth/login",
  "/api/auth/setup",
  "/api/auth/logout",
];

async function isValidToken(token: string): Promise<boolean> {
  const secret = process.env.JWT_SECRET;
  if (!secret) return false;
  try {
    await jwtVerify(token, new TextEncoder().encode(secret));
    return true;
  } catch {
    return false;
  }
}

const PUBLIC_FILE = /\.(?:jpg|jpeg|png|gif|svg|ico|webp|avif|css|js|map|txt|xml|woff2?)$/i;

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow static assets & Next internals
  if (
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    PUBLIC_FILE.test(pathname)
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const authenticated = token ? await isValidToken(token) : false;

  // An active session must never land on an entry screen or the root redirect.
  if (
    authenticated &&
    (pathname === "/" || AUTH_ENTRY_PATHS.includes(pathname))
  ) {
    return NextResponse.redirect(new URL(DASHBOARD_PATH, request.url));
  }

  // Public auth endpoints must remain reachable so login/logout can work.
  if (PUBLIC_API_PATHS.some((path) => pathname.startsWith(path))) {
    return NextResponse.next();
  }

  if (PUBLIC_PAGE_PATHS.some((path) => pathname.startsWith(path))) {
    return NextResponse.next();
  }

  // Cron/automation endpoints authenticate via CRON_SECRET header in route handler
  if (
    pathname === "/api/automation/generate" ||
    pathname === "/api/automation/publish" ||
    pathname === "/api/automation/recovery"
  ) {
    return NextResponse.next();
  }

  if (!authenticated) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
