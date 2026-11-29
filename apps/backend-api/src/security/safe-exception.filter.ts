import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { Response } from "express";

/**
 * Các controller hiện bọc lỗi kiểu `Failed to ...: ${error.message}` (lộ câu lệnh Prisma, đường dẫn...).
 * Ở production, lỗi 5xx chỉ trả thông báo chung; chi tiết được ghi log phía server.
 */
@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() !== "http") throw exception;
    const res = host.switchToHttp().getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status < 500) {
      const body = (exception as HttpException).getResponse();
      res.status(status).json(
        typeof body === "string" ? { statusCode: status, message: body } : body,
      );
      return;
    }

    console.error("Unhandled server error:", exception);
    const message =
      process.env.NODE_ENV === "production"
        ? "Đã xảy ra lỗi hệ thống, vui lòng thử lại sau."
        : exception instanceof Error
          ? exception.message
          : String(exception);
    res.status(status).json({ statusCode: status, message });
  }
}
