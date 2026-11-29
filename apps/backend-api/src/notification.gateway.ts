import {
  WebSocketGateway,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketServer,
} from "@nestjs/websockets";
import { JwtService } from "@nestjs/jwt";
import { Server, WebSocket } from "ws";
import { IncomingMessage } from "http";
import { AuthPayload } from "./security/auth";

const WS_UNAUTHORIZED = 4401;

@WebSocketGateway({ cors: true })
export class NotificationGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  constructor(private readonly jwt: JwtService) {}

  // Map of tenantId -> Set of WebSockets
  private tenantClients: Map<string, Set<WebSocket>> = new Map();
  // Map of WebSocket -> tenantId (for quick lookup during disconnect)
  private clientTenants: Map<WebSocket, string> = new Map();
  // Các kết nối của Super Admin (internal-admin)
  private adminClients: Set<WebSocket> = new Set();

  afterInit(server: Server) {
    console.log("🚀 Notification WebSocket Gateway initialized.");
  }

  /**
   * Kết nối phải kèm ?token=<access token>. Salon được gắn theo tenantId trong token
   * (không tin tenantId do client tự gửi).
   */
  handleConnection(client: WebSocket, request: IncomingMessage) {
    let payload: AuthPayload | null = null;
    try {
      const url = new URL(request?.url || "", "http://localhost");
      const token = url.searchParams.get("token");
      if (token) payload = this.jwt.verify<AuthPayload>(token);
    } catch {
      payload = null;
    }

    if (!payload) {
      client.close(WS_UNAUTHORIZED, "Unauthorized");
      return;
    }

    if (payload.kind === "admin") {
      this.adminClients.add(client);
      console.log(`🔌 Super Admin connected. Total admin clients: ${this.adminClients.size}`);
    } else if (payload.tenantId) {
      const tenantId = payload.tenantId;
      if (!this.tenantClients.has(tenantId)) {
        this.tenantClients.set(tenantId, new Set());
      }
      this.tenantClients.get(tenantId)!.add(client);
      this.clientTenants.set(client, tenantId);
      console.log(
        `🔌 Client connected to tenant: ${tenantId}. Total tenant clients: ${this.tenantClients.get(tenantId)!.size}`,
      );
    }

    // Gửi phản hồi chào mừng
    client.send(
      JSON.stringify({
        event: "system.welcome",
        data: {
          message: "Connected to Admin Notification System",
          time: new Date().toISOString(),
        },
      }),
    );
  }

  handleDisconnect(client: WebSocket) {
    if (this.adminClients.delete(client)) {
      console.log("❌ Super Admin disconnected.");
      return;
    }
    const tenantId = this.clientTenants.get(client);
    if (tenantId) {
      const clients = this.tenantClients.get(tenantId);
      if (clients) {
        clients.delete(client);
        if (clients.size === 0) {
          this.tenantClients.delete(tenantId);
        }
      }
      this.clientTenants.delete(client);
      console.log(`❌ Client disconnected from tenant: ${tenantId}.`);
    }
  }

  private sendTo(clients: Iterable<WebSocket>, payload: string) {
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(payload);
        } catch (error) {
          console.error("Failed to send message to client:", error);
        }
      }
    }
  }

  /**
   * Phát đi thông báo tới tất cả các client thuộc 1 tenant cụ thể
   */
  broadcastToTenant(tenantId: string, event: string, data: any) {
    console.log(`📢 Broadcasting event "${event}" to tenant "${tenantId}":`, data);
    const clients = this.tenantClients.get(tenantId);
    if (!clients) return;
    this.sendTo(clients, JSON.stringify({ event, data }));
  }

  /**
   * Phát sự kiện hệ thống cho internal-admin; nếu sự kiện liên quan một salon
   * thì gửi thêm cho đúng salon đó (không gửi cho các salon khác).
   */
  broadcast(event: string, data: any, tenantId?: string | null) {
    console.log(`📢 Broadcasting system event: ${event}`, data);
    const payload = JSON.stringify({ event, data });
    this.sendTo(this.adminClients, payload);
    if (tenantId) {
      const clients = this.tenantClients.get(tenantId);
      if (clients) this.sendTo(clients, payload);
    }
  }
}
