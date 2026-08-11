import { BadRequestException, Injectable, UnauthorizedException } from "@nestjs/common";
import { authenticator } from "otplib";
import * as QRCode from "qrcode";
import { randomBytes, createHash } from "node:crypto";
import { PrismaService } from "../../infra/prisma/prisma.service";

function hashBackupCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

@Injectable()
export class MfaService {
  constructor(private readonly prisma: PrismaService) {}

  async setup(userId: string, email: string) {
    const secret = authenticator.generateSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { mfaSecret: secret } });
    const otpauth = authenticator.keyuri(email, "NEXUS BUILD", secret);
    const qrDataUrl = await QRCode.toDataURL(otpauth);
    return { secret, qrDataUrl };
  }

  async enable(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Call /auth/mfa/setup first" });
    }
    if (!authenticator.verify({ token: code, secret: user.mfaSecret })) {
      throw new UnauthorizedException({ code: "MFA_INVALID_CODE", message: "Invalid authenticator code" });
    }

    const backupCodes = Array.from({ length: 8 }, () => randomBytes(5).toString("hex"));
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: true, mfaBackupCodes: backupCodes.map(hashBackupCode) },
    });
    return { backupCodes };
  }

  async disable(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: false, mfaSecret: null, mfaBackupCodes: [] },
    });
  }

  async verify(userId: string, code: string): Promise<boolean> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret) return false;

    if (authenticator.verify({ token: code, secret: user.mfaSecret })) return true;

    const hashed = hashBackupCode(code);
    if (user.mfaBackupCodes.includes(hashed)) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { mfaBackupCodes: user.mfaBackupCodes.filter((c) => c !== hashed) },
      });
      return true;
    }
    return false;
  }
}
