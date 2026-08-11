import { NextRequest, NextResponse } from "next/server";
import { callApi, clearSessionCookies, jsonResponse, readAccessToken } from "@/lib/api/server";

export async function POST(req: NextRequest) {
  const accessToken = readAccessToken(req);
  const result = await callApi("/auth/logout", { method: "POST", accessToken });
  const res = jsonResponse(result);
  clearSessionCookies(res as NextResponse);
  return res;
}
