export const ACCESS_COOKIE = "nb_at";
export const REFRESH_COOKIE = "nb_rt";

export const accessCookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
