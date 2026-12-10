import type { ErrorRequestHandler } from "express";
import AppError from "../utils/AppError";
import responseFormat from "../utils/responseFormat";

type ErrorResponse = {
  statusCode: number;
  message: string;
};

const DATABASE_ERRORS: Readonly<Record<string, ErrorResponse>> = {
  "22P02": { statusCode: 400, message: "Invalid ID format" },
  "22003": { statusCode: 400, message: "Numeric value is out of range" },
  "23502": { statusCode: 400, message: "A required field is missing" },
  "23503": { statusCode: 409, message: "Related record constraint violation" },
  "23505": { statusCode: 409, message: "Email already registered" },
  "23514": { statusCode: 400, message: "Request violates a data constraint" },
  "40001": {
    statusCode: 409,
    message: "Request conflicted with another transaction. Please retry.",
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const getDatabaseError = (error: unknown): ErrorResponse | undefined => {
  if (!isRecord(error) || typeof error.code !== "string") {
    return undefined;
  }

  return DATABASE_ERRORS[error.code];
};

const isInvalidJsonError = (error: unknown): boolean =>
  error instanceof SyntaxError && isRecord(error) && "body" in error;

const globalErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let statusCode = 500;
  let message = "Internal server error";

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
  } else if (isInvalidJsonError(err)) {
    statusCode = 400;
    message = "Invalid JSON payload";
  } else {
    const databaseError = getDatabaseError(err);

    if (databaseError) {
      statusCode = databaseError.statusCode;
      message = databaseError.message;
    } else if (err instanceof Error && process.env.NODE_ENV !== "production") {
      message = err.message || message;
    }
  }

  if (statusCode >= 500) {
    const publicMessage =
      process.env.NODE_ENV === "production"
        ? "Internal server error"
        : message;

    responseFormat(res, {
      statusCode,
      success: false,
      message: publicMessage,
      error: publicMessage,
    });
    return;
  }

  responseFormat(res, {
    statusCode,
    success: false,
    message,
  });
};

export default globalErrorHandler;