import { useEffect, useRef } from "react";
import { useAuthStore } from "../store/useAuthStore";
import { getAccessToken } from "../utils/authToken";

type MessageCallback = (event: string, data: any) => void;

class WebSocketService {
  private static instance: WebSocketService | null = null;
  private ws: WebSocket | null = null;
  private listeners: Set<MessageCallback> = new Set();
  private reconnectTimeout: any = null;
  private url: string;

  private constructor() {
    this.url = this.getDefaultWsUrl();
  }

  private getDefaultWsUrl(): string {
    const isHttps = window.location.protocol === "https:";
    const protocol = isHttps ? "wss:" : "ws:";
    const host = window.location.hostname || "localhost";

    // In development mode (Vite), backend api runs on port 3000.
    // In production mode, WebSocket server is hosted on the same port as the client webpage.
    const isDev = import.meta.env.DEV;
    const port = isDev ? "3000" : window.location.port;
    const hostWithPort = port ? `${host}:${port}` : host;

    return `${protocol}//${hostWithPort}`;
  }

  public static getInstance(): WebSocketService {
    if (!WebSocketService.instance) {
      WebSocketService.instance = new WebSocketService();
    }
    return WebSocketService.instance;
  }

  // Server xác định salon từ token, tenantId chỉ dùng để biết khi nào cần kết nối lại
  public updateTenant(tenantId: string | null) {
    const baseUrl = this.getDefaultWsUrl();
    const token = getAccessToken();
    if (!tenantId || !token) return;
    const newUrl = `${baseUrl}?token=${encodeURIComponent(token)}`;
    if (
      this.url === newUrl &&
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return; // No need to reconnect
    }

    this.url = newUrl;
    console.log("Updating WebSocket tenant URL and reconnecting:", this.url);

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    this.connect();
  }

  private connect() {
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch (e) {}
    }

    console.log("Connecting to WebSocket:", this.url);
    this.ws = new WebSocket(this.url);

    this.ws.onopen = () => {
      console.log("✅ WebSocket connection established successfully.");
    };

    this.ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload && payload.event) {
          this.listeners.forEach((callback) => {
            try {
              callback(payload.event, payload.data);
            } catch (err) {
              console.error("Error in WebSocket subscriber callback:", err);
            }
          });
        }
      } catch (err) {
        console.error("Error parsing WebSocket message:", err);
      }
    };

    this.ws.onclose = (event) => {
      // 4401: token không hợp lệ — không thử lại, chờ đăng nhập lại
      if (event.code === 4401) return;
      console.log("WebSocket connection closed. Retrying in 5 seconds...");
      this.scheduleReconnect();
    };

    this.ws.onerror = (error) => {
      console.error("WebSocket error:", error);
      this.ws?.close();
    };
  }

  private scheduleReconnect() {
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
    }
    this.reconnectTimeout = setTimeout(() => {
      this.connect();
    }, 5000);
  }

  public subscribe(callback: MessageCallback): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }
}

/**
 * Custom React hook to subscribe to real-time WebSocket events.
 *
 * @param onMessage Optional callback function called when a message is received
 */
export const useWebSocket = (onMessage?: MessageCallback) => {
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const currentTenantId = useAuthStore((state) => state.currentTenantId);

  useEffect(() => {
    const wsService = WebSocketService.getInstance();
    wsService.updateTenant(currentTenantId);
  }, [currentTenantId]);

  useEffect(() => {
    if (!onMessageRef.current) return;

    const wsService = WebSocketService.getInstance();
    const unsubscribe = wsService.subscribe((event, data) => {
      if (onMessageRef.current) {
        onMessageRef.current(event, data);
      }
    });

    return unsubscribe;
  }, []);
};
