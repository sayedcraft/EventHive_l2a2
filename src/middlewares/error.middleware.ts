import type { ErrorRequestHandler } from "express";
import AppError from "../utils/AppError";
import responseFormat from "../utils/responseFormat";

const globalErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let statusCode = 500;
  let message = "Internal server error";

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
  } else if (err?.code === "23505") {
    statusCode = 409;
    message = "Email already registered";
  } else if (err instanceof SyntaxError && "body" in err) {
    statusCode = 400;
    message = "Invalid JSON payload";
 
  } else if (err?.code === "22P02") {
    statusCode = 400;
    message = "Invalid ID format";
    } else if (err instanceof Error) {
    message = err.message || message;
  }

  responseFormat(res, {
    statusCode,
    success: false,
    message,
    error: statusCode === 500 ? "Internal server error" : undefined,
  });
};

export default globalErrorHandler;