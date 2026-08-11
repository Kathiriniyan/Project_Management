import { NextRequest, NextResponse } from "next/server";
import { callApi, extractRefreshTokenFromSetCookie, jsonResponse, setSessionCookies } from "@/lib/api/server";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const result = await callApi("/auth/accept-invitation", { method: "POST", body: JSON.stringify(body) });

  const res = jsonResponse(result);
  if (result.status === 200) {
    const data = (result.body as { data?: { accessToken?: string; expiresIn?: number } })?.data;
    if (data?.accessToken) {
      setSessionCookies(res as NextResponse, data.accessToken, data.expiresIn ?? 900, extractRefreshTokenFromSetCookie(result.setCookie));
    }
  }
  return res;
}
