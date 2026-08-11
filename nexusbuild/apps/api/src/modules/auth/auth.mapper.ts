import type { AuthUserDto } from "@nexusbuild/contracts";
import { Prisma } from "@prisma/client";

const userWithRole = Prisma.validator<Prisma.UserDefaultArgs>()({
  include: { role: { include: { permissions: { include: { permission: true } } } } },
});

export type UserWithRole = Prisma.UserGetPayload<typeof userWithRole>;

export function permissionsOf(user: UserWithRole): string[] {
  return user.role.permissions.map((rp) => rp.permission.key);
}

export function toAuthUserDto(user: UserWithRole): AuthUserDto {
  return {
    id: user.id,
    orgId: user.orgId,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    avatarFileId: user.avatarFileId,
    roleId: user.roleId,
    roleKey: user.role.key,
    roleName: user.role.name,
    isGlobalRole: user.role.isGlobal,
    permissions: permissionsOf(user),
    mustChangePassword: user.mustChangePassword,
    mfaEnabled: user.mfaEnabled,
    status: user.status,
  };
}

export { userWithRole };
