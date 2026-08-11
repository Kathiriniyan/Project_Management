import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { RedisService } from "../../infra/redis/redis.service";

interface SocketClaims {
  sub: string;
}

/**
 * Auth handshake reads the same httpOnly `nb_at` cookie the BFF sets for
 * ordinary HTTP requests — never a token exposed to client JS. The
 * browser attaches the cookie automatically to the Socket.IO handshake
 * request as long as the client connects with `withCredentials: true`.
 * A bare bearer token in `auth.token` is accepted too, for non-browser
 * clients. Rooms are per-user (`user:{id}`) and per-project
 * (`project:{id}`) — see 03-BACKEND-NESTJS.md §8. The Redis adapter makes
 * broadcast correctness independent of which API replica a given socket
 * happens to be connected to.
 */
@WebSocketGateway({ cors: { origin: true, credentials: true } })
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit {
  @WebSocketServer() server!: Server;
  private readonly logger = new Logger(NotificationsGateway.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
  ) {}

  async afterInit(server: Server) {
    const pub = this.redis.client.duplicate();
    const sub = this.redis.client.duplicate();
    server.adapter(createAdapter(pub, sub));
  }

  async handleConnection(client: Socket) {
    const token = (client.handshake.auth?.token as string) ?? this.extractCookieToken(client);
    if (!token) return client.disconnect();

    try {
      const claims = await this.jwt.verifyAsync<SocketClaims>(token, {
        publicKey: Buffer.from(this.config.get<string>("JWT_PUBLIC_KEY_BASE64")!, "base64").toString("utf8"),
        algorithms: ["RS256"],
      });
      client.data.userId = claims.sub;
      await client.join(`user:${claims.sub}`);
    } catch {
      client.disconnect();
    }
  }

  private extractCookieToken(client: Socket): string | undefined {
    const raw = client.handshake.headers.cookie;
    if (!raw) return undefined;
    const match = /nb_at=([^;]+)/.exec(raw);
    return match?.[1];
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`Socket disconnected: ${client.id}`);
  }

  joinProject(client: Socket, projectId: string) {
    client.join(`project:${projectId}`);
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  emitToProject(projectId: string, event: string, payload: unknown) {
    this.server?.to(`project:${projectId}`).emit(event, payload);
  }
}
