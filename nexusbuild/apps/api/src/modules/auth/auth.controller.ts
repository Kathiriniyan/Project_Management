import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, Res, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  acceptInvitationSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaDisableSchema,
  mfaEnableSchema,
  mfaVerifySchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
  type AcceptInvitationInput,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type LoginInput,
  type MfaDisableInput,
  type MfaEnableInput,
  type MfaVerifyInput,
  type ResetPasswordInput,
  type UpdateProfileInput,
  type VerifyEmailInput,
} from "@nexusbuild/contracts";
import { Public } from "../../common/decorators/public.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthContext } from "../../common/types/auth-context";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { AuthService, type LoginResult } from "./auth.service";

const REFRESH_COOKIE = "nb_rt";
const REFRESH_COOKIE_PATH = "/auth";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Post("login")
  @Public()
  @HttpCode(200)
  async login(@Body(new ZodValidationPipe(loginSchema)) body: LoginInput, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const result = await this.auth.login(body.email, body.password, this.meta(req));
    return this.respondWithTokens(result, res);
  }

  @Post("mfa/verify")
  @Public()
  @HttpCode(200)
  async verifyMfa(@Body(new ZodValidationPipe(mfaVerifySchema)) body: MfaVerifyInput, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const result = await this.auth.verifyMfaAndLogin(body.mfaToken, body.code, this.meta(req));
    return this.respondWithTokens(result, res);
  }

  @Post("refresh")
  @Public()
  @HttpCode(200)
  async refresh(@Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (!raw) throw new UnauthorizedException({ code: "UNAUTHENTICATED", message: "Missing refresh token" });
    const result = await this.auth.refresh(raw, this.meta(req));
    this.setRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken, expiresIn: result.expiresIn };
  }

  @Post("forgot-password")
  @Public()
  @HttpCode(204)
  async forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput) {
    await this.auth.forgotPassword(body.email);
  }

  @Post("reset-password")
  @Public()
  @HttpCode(204)
  async resetPassword(@Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput) {
    await this.auth.resetPassword(body.token, body.newPassword);
  }

  @Post("verify-email")
  @Public()
  @HttpCode(204)
  async verifyEmail(@Body(new ZodValidationPipe(verifyEmailSchema)) body: VerifyEmailInput) {
    await this.auth.verifyEmail(body.token);
  }

  @Post("resend-verification")
  @HttpCode(204)
  async resendVerification(@CurrentUser() user: AuthContext) {
    await this.auth.sendVerificationEmail(user.sub);
  }

  @Post("accept-invitation")
  @Public()
  @HttpCode(200)
  async acceptInvitation(@Body(new ZodValidationPipe(acceptInvitationSchema)) body: AcceptInvitationInput, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const result = await this.auth.acceptInvitation(body.token, body.firstName, body.lastName, body.password, this.meta(req));
    return this.respondWithTokens(result, res);
  }

  @Post("logout")
  @HttpCode(204)
  async logout(@CurrentUser() user: AuthContext, @Res({ passthrough: true }) res: FastifyReply) {
    await this.auth.logout(user.sid);
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
  }

  @Post("logout-all")
  @HttpCode(204)
  async logoutAll(@CurrentUser() user: AuthContext, @Res({ passthrough: true }) res: FastifyReply) {
    await this.auth.logoutAll(user.sub);
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
  }

  @Get("me")
  async me(@CurrentUser() user: AuthContext) {
    return this.auth.me(user.sub);
  }

  @Patch("me")
  async updateMe(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput) {
    return this.auth.updateProfile(user.sub, body);
  }

  @Post("change-password")
  @HttpCode(204)
  async changePassword(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput) {
    await this.auth.changePassword(user.sub, body.currentPassword, body.newPassword, user.sid);
  }

  @Get("sessions")
  async sessions(@CurrentUser() user: AuthContext) {
    return this.auth.listSessions(user.sub);
  }

  @Delete("sessions/:id")
  @HttpCode(204)
  async revokeSession(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    await this.auth.revokeSession(user.sub, id);
  }

  @Post("mfa/setup")
  async mfaSetup(@CurrentUser() user: AuthContext) {
    const me = await this.auth.me(user.sub);
    return this.auth.setupMfa(user.sub, me.email);
  }

  @Post("mfa/enable")
  async mfaEnable(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(mfaEnableSchema)) body: MfaEnableInput) {
    return this.auth.enableMfa(user.sub, body.code);
  }

  @Post("mfa/disable")
  @HttpCode(204)
  async mfaDisable(@CurrentUser() user: AuthContext, @Body(new ZodValidationPipe(mfaDisableSchema)) body: MfaDisableInput) {
    await this.auth.disableMfa(user.sub, body.password);
  }

  private meta(req: FastifyRequest) {
    return { ipAddress: req.ip, userAgent: req.headers["user-agent"] };
  }

  private respondWithTokens(result: LoginResult, res: FastifyReply) {
    if (result.refreshToken) {
      this.setRefreshCookie(res, result.refreshToken);
    }
    const { refreshToken: _drop, ...body } = result;
    if (!body.accessToken && !body.requiresMfa) {
      throw new BadRequestException({ code: "INTERNAL_ERROR", message: "Login did not produce a token" });
    }
    return body;
  }

  private setRefreshCookie(res: FastifyReply, token: string) {
    res.setCookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: this.config.get<boolean>("COOKIE_SECURE"),
      sameSite: "strict",
      domain: this.config.get<string>("COOKIE_DOMAIN"),
      path: REFRESH_COOKIE_PATH,
      maxAge: this.config.get<number>("JWT_REFRESH_TTL"),
    });
  }
}
