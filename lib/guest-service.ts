import { NextRequest, NextResponse } from "next/server";
import { GUIDED_COOKIE } from "./guided-experience";
import { requireValue } from "./security";

export function guestServiceOrigin() {
  const address = process.env.BINGOO_GUEST_URL;
  if (!address || !URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol !== "https:" || url.username || url.password || url.origin === process.env.APP_ORIGIN) return null;
  return url.origin;
}

// The public site hosts the interface. Only the demo service owns the guest session and records.
export async function guestRequest(req: NextRequest, origin: string, parts: string[], body?: unknown) {
  const path = parts.join("/");
  const allowed = ["experience/start", "experience/progress", "session", "settings", "spaces", "logout"].includes(path)
    || /^workspace\/[0-9a-f-]{36}(?:\/[A-Za-z]+)?$/.test(path);
  requireValue(allowed && origin !== req.nextUrl.origin, "missingRecord", 404);
  const headers = new Headers({"x-bingoo-experience": "1", Origin: origin});
  const session = req.cookies.get(GUIDED_COOKIE)?.value;
  if (session && /^demo_[\w-]{43}$/.test(session)) headers.set("Cookie", GUIDED_COOKIE + "=" + session);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const upstream = await fetch(origin + "/api/" + path + req.nextUrl.search, {
    method: req.method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(55000)
  });
  const response = new NextResponse(upstream.body, {status: upstream.status, headers: {
    "Cache-Control": "private, no-store", Vary: "Cookie, x-bingoo-experience", "Content-Type": "application/json"
  }});
  for (const cookie of upstream.headers.getSetCookie()) {
    if (cookie.startsWith(GUIDED_COOKIE + "=") && !/;\s*domain=/i.test(cookie)) response.headers.append("Set-Cookie", cookie);
  }
  return response;
}
