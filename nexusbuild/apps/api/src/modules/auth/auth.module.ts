import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { CommonModule } from "../../common/common.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { MfaService } from "./mfa.service";
import { TokenService } from "./token.service";

@Module({
  imports: [CommonModule, AuditModule],
  controllers: [AuthController],
  providers: [AuthService, TokenService, MfaService],
  exports: [AuthService, TokenService],
})
export class AuthModule {}
