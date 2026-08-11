import { SetMetadata } from "@nestjs/common";

export const PERMS_KEY = "permissions";

/** @Permissions('material_request:approve') — every non-@Public() controller method needs one or the other. */
export const Permissions = (...perms: string[]) => SetMetadata(PERMS_KEY, perms);
