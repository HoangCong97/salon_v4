import { useEffect, useRef, useState } from "react";
import { WS_BASE, getAdminToken } from "../utils/adminAuth";

type MessageCallback = (event: string, data: any) => void;

class WebSocketService {
  private static instance: WebSocketService | null = null;
  private ws: WebSocket | null = null;
  private listeners: Set<MessageCallback> = new Set();
  private reconnectTimeout: any = null;
  private statusListeners: Set<(connected: boolean) => void> = new Set();
  public connected = false;

  private setConnected(value: boolean) {
    if (this.connected === value) return;
    this.connected = value;
    this.statusListeners.forEach((cb) => cb(value));
  }

  public subscribeStatus(callback: (connected: boolean) => void): () => void {
    this.statusListeners.add(callback);
    return () => {
      this.statusListeners.delete(callback);
    };
  }
  private get url() {
    return `${WS_BASE}?token=${encodeURIComponent(getAdminToken() || "")}`;
  }

  private constructor() {
    this.connect();
  }

  public static getInstance(): WebSocketService {
    if (!WebSocketService.instance) {
      WebSocketService.instance = new WebSocketService();
    }
    return WebSocketService.instance;
  }

  private connect() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch (e) {}
    }

    console.log("Connecting to WebSocket...");
    this.ws = new WebSocket(this.url);

    this.ws.onopen = () => {
      console.log("✅ WebSocket connection established successfully.");
      this.setConnected(true);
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
      this.setConnected(false);
      // 4401: token không hợp lệ — không thử lại
      if (event.code === 4401) return;
      console.log("WebSocket connection closed. Retrying in 5 seconds...");
      this.scheduleReconnect();
    };

    this.ws.onerror = (error) => {
      console.error("WebSocket error:", error);
      // close will trigger close handler which schedules reconnect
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

/** Trạng thái kết nối realtime thật (dùng cho chỉ báo "Live" trên Topbar) */
export const useWebSocketStatus = () => {
  const [connected, setConnected] = useState(
    () => WebSocketService.getInstance().connected,
  );
  useEffect(() => {
    const service = WebSocketService.getInstance();
    setConnected(service.connected);
    return service.subscribeStatus(setConnected);
  }, []);
  return connected;
};
