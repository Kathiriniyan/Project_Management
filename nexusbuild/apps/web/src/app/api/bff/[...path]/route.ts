import { NextRequest, NextResponse } from "next/server";
import { callApi, extractRefreshTokenFromSetCookie, jsonResponse, readAccessToken, readRefreshToken, setSessionCookies } from "@/lib/api/server";

async function handle(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path: pathSegments } = await context.params;
  const path = "/" + pathSegments.join("/");
  const search = req.nextUrl.search;
  const accessToken = readAccessToken(req);
  const method = req.method;
  const hasBody = method !== "GET" && method !== "DELETE" && method !== "HEAD";
  const rawBody = hasBody ? await req.text() : undefined;
  // Fastify rejects an empty body when Content-Type: application/json is
  // present, so an empty-body POST (e.g. /auth/mfa/setup) must omit it
  // entirely rather than forward "".
  const body = rawBody ? rawBody : undefined;

  let result = await callApi(`${path}${search}`, { method, body, accessToken });

  // Transparent refresh-and-replay on an expired access token — the
  // browser never has to know a token expired mid-session.
  if (result.status === 401 && (result.body as { error?: { code?: string } })?.error?.code === "TOKEN_EXPIRED") {
    const refreshCookie = readRefreshToken(req);
    if (refreshCookie) {
      const refreshed = await callApi("/auth/refresh", { method: "POST", refreshCookie });
      if (refreshed.status === 200) {
        const data = (refreshed.body as { data?: { accessToken?: string; expiresIn?: number } })?.data;
        if (data?.accessToken) {
          result = await callApi(`${path}${search}`, { method, body, accessToken: data.accessToken });
          const res = jsonResponse(result);
          setSessionCookies(res as NextResponse, data.accessToken, data.expiresIn ?? 900, extractRefreshTokenFromSetCookie(refreshed.setCookie));
          return res;
        }
      }
    }
  }

  return jsonResponse(result);
}

export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };
