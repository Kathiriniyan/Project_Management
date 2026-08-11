import { NextRequest, NextResponse } from "next/server";
import { callApi, clearSessionCookies, extractRefreshTokenFromSetCookie, jsonResponse, readRefreshToken, setSessionCookies } from "@/lib/api/server";

export async function POST(req: NextRequest) {
  const refreshCookie = readRefreshToken(req);
  if (!refreshCookie) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHENTICATED", message: "No session" } }, { status: 401 });
  }

  const result = await callApi("/auth/refresh", { method: "POST", refreshCookie });
  const res = jsonResponse(result);

  if (result.status === 200) {
    const data = (result.body as { data?: { accessToken?: string; expiresIn?: number } })?.data;
    if (data?.accessToken) {
      setSessionCookies(res as NextResponse, data.accessToken, data.expiresIn ?? 900, extractRefreshTokenFromSetCookie(result.setCookie));
    }
  } else {
    clearSessionCookies(res as NextResponse);
  }
  return res;
}
