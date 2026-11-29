import "./load-env";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import * as express from "express";
import * as path from "path";
import helmet from "helmet";
import { WsAdapter } from "@nestjs/platform-ws";

/**
 * CORS: CORS_ORIGINS (phân tách bằng dấu phẩy) nếu có; nếu không thì chỉ cho phép
 * localhost và mạng nội bộ (để test trên điện thoại cùng Wi-Fi khi dev).
 */
function buildCorsOrigin() {
  const configured = process.env.CORS_ORIGINS?.split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  if (configured?.length) return configured;
  if (process.env.NODE_ENV === "production") {
    console.warn("⚠️  CORS_ORIGINS chưa được cấu hình — mọi request cross-origin sẽ bị chặn.");
    return false;
  }
  return /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/;
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useWebSocketAdapter(new WsAdapter(app));

  // Header bảo mật; cho phép trang khác cổng hiển thị ảnh trong /uploads
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

  // Ảnh upload tối đa 5MB (~7MB khi mã hóa base64)
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ limit: "10mb", extended: true }));
  app.enableCors({ origin: buildCorsOrigin() });

  // Serve static files from the uploads directory
  app.use(
    "/uploads",
    express.static(path.join(process.cwd(), "uploads"), {
      dotfiles: "deny",
      index: false,
    }),
  );

  const port = process.env.PORT || 3000;
  await app.listen(port, "0.0.0.0");
  console.log(`Application is running on port ${port} (0.0.0.0)`);
}
bootstrap();
