import "server-only";
import { cookies } from "next/headers";
import type { AuthUserDto } from "@nexusbuild/contracts";
import { ACCESS_COOKIE } from "./cookies";

const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/** Server Components read the cookie directly and call the API over the container network — no extra BFF hop. */
export async function getCurrentUser(): Promise<AuthUserDto | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_COOKIE)?.value;
  if (!token) return null;

  const res = await fetch(`${API_INTERNAL_URL}/auth/me`, {
    headers: { authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const body = await res.json();
  return body.data as AuthUserDto;
}
