import { NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE, REFRESH_COOKIE, accessCookieOptions } from "@/lib/auth/cookies";

const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface UpstreamResult {
  status: number;
  body: unknown;
  setCookie: string | null;
  /** Upstream Content-Type, so non-JSON documents can be passed through untouched. */
  contentType: string | null;
}

/** Calls the NestJS API directly (server-side only — never exposed to the browser). */
export async function callApi(path: string, init: RequestInit & { accessToken?: string; refreshCookie?: string } = {}): Promise<UpstreamResult> {
  const headers = new Headers(init.headers);
  // Fastify rejects an empty body when this header is present, so it must
  // only be set when there's actually a JSON body to send.
  if (init.body) headers.set("content-type", "application/json");
  if (init.accessToken) headers.set("authorization", `Bearer ${init.accessToken}`);
  if (init.refreshCookie) headers.set("cookie", `${REFRESH_COOKIE}=${init.refreshCookie}`);

  const res = await fetch(`${API_INTERNAL_URL}${path}`, { ...init, headers, cache: "no-store" });
  const setCookie = res.headers.get("set-cookie");
  const contentType = res.headers.get("content-type");
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    if (contentType?.includes("application/json")) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    } else {
      // HTML (the PO print view) and CSV (report exports) stay as raw text.
      body = text;
    }
  }
  return { status: res.status, body, setCookie, contentType };
}

/** Extracts the raw refresh-token value from the API's `Set-Cookie: nb_rt=...` header so the BFF can re-issue it under its own domain/path. */
export function extractRefreshTokenFromSetCookie(setCookie: string | null): { value: string; maxAge: number } | null {
  if (!setCookie) return null;
  const match = /nb_rt=([^;]+)/.exec(setCookie);
  if (!match) return null;
  const maxAgeMatch = /Max-Age=(\d+)/i.exec(setCookie);
  return { value: match[1] ?? "", maxAge: maxAgeMatch?.[1] ? Number(maxAgeMatch[1]) : 60 * 60 * 24 * 14 };
}

export function setSessionCookies(res: NextResponse, accessToken: string, expiresIn: number, refresh: { value: string; maxAge: number } | null) {
  res.cookies.set(ACCESS_COOKIE, accessToken, { ...accessCookieOptions, maxAge: expiresIn });
  if (refresh) {
    res.cookies.set(REFRESH_COOKIE, refresh.value, { ...accessCookieOptions, path: "/api/bff/auth", maxAge: refresh.maxAge });
  }
}

export function clearSessionCookies(res: NextResponse) {
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.set(REFRESH_COOKIE, "", { ...accessCookieOptions, path: "/api/bff/auth", maxAge: 0 });
}

export function readAccessToken(req: NextRequest): string | undefined {
  return req.cookies.get(ACCESS_COOKIE)?.value;
}

export function readRefreshToken(req: NextRequest): string | undefined {
  return req.cookies.get(REFRESH_COOKIE)?.value;
}

/**
 * Pass-through to the browser. JSON keeps the API's {success,data|error}
 * envelope; anything else (the purchase-order print view, CSV exports) is
 * relayed with its own content type rather than being re-encoded as a JSON
 * string.
 */
export function jsonResponse(result: UpstreamResult, init?: ResponseInit) {
  const isJson = result.contentType === null || result.contentType.includes("application/json");
  if (isJson) {
    return NextResponse.json(result.body ?? {}, { status: result.status, ...init });
  }
  return new NextResponse(typeof result.body === "string" ? result.body : "", {
    status: result.status,
    ...init,
    headers: { "content-type": result.contentType ?? "text/plain; charset=utf-8" },
  });
}
