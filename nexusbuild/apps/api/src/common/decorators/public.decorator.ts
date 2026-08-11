import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC_KEY = "isPublic";

/** Marks a route as not requiring authentication. Required on every route that skips @Permissions(). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
