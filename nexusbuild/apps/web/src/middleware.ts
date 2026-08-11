import { NextRequest, NextResponse } from "next/server";
import { decodeJwt } from "jose";
import { ACCESS_COOKIE } from "@/lib/auth/cookies";

interface AccessClaims {
  roleKey?: string;
  mustChangePassword?: boolean;
}

const AUTH_ROUTES = ["/login", "/forgot-password", "/reset-password", "/verify-email", "/accept-invitation", "/mfa"];

/**
 * UX redirect layer only — the API's guards are the real enforcement.
 * We never verify the token here (no public key on the edge), just read
 * its claims to decide where to send the user.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get(ACCESS_COOKIE)?.value;
  const isAuthRoute = AUTH_ROUTES.some((r) => pathname.startsWith(r));

  if (!token && !isAuthRoute) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (token && isAuthRoute && pathname !== "/force-password-change") {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  if (token) {
    let claims: AccessClaims = {};
    try {
      claims = decodeJwt<AccessClaims>(token);
    } catch {
      // malformed cookie — let the API 401 it downstream
    }
    if (claims.mustChangePassword && pathname !== "/force-password-change") {
      return NextResponse.redirect(new URL("/force-password-change", req.url));
    }
    if (claims.roleKey === "CLIENT" && !pathname.startsWith("/portal")) {
      return NextResponse.redirect(new URL("/portal", req.url));
    }
    if (claims.roleKey === "LABOUR" && pathname === "/dashboard") {
      return NextResponse.redirect(new URL("/my-tasks", req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next|favicon|images|api/bff).*)"],
};
