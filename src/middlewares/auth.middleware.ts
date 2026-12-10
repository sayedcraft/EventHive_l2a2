import type { RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import config from "../config/env";
import type { Role } from "../types";
import { USER_ROLE } from "../types";
import AppError from "../utils/AppError";

const VALID_ROLES: ReadonlySet<string> = new Set(Object.values(USER_ROLE));

const isRole = (value: unknown): value is Role =>
  typeof value === "string" && VALID_ROLES.has(value);

const isAuthenticatedPayload = (
  payload: string | JwtPayload,
): payload is JwtPayload & { id: number; role: Role } => {
  if (typeof payload !== "object" || payload === null) {
    return false;
  }

  const id: unknown = payload.id;
  const role: unknown = payload.role;

  return (
    typeof id === "number" &&
    Number.isSafeInteger(id) &&
    id > 0 &&
    isRole(role)
  );
};

const authMiddleware = (...allowedRoles: Role[]): RequestHandler => {
  return (req, _res, next) => {
    const authorization = req.get("authorization")?.trim();

    if (!authorization) {
      return next(new AppError(401, "Authorization token is missing"));
    }

    const bearerMatch = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!bearerMatch) {
      return next(new AppError(401, "Invalid authorization header"));
    }

    const token = bearerMatch[1];
    if (!token) {
      return next(new AppError(401, "Invalid authorization header"));
    }

    let payload: string | JwtPayload;
    try {
      payload = jwt.verify(token, config.jwt_secret, {
        algorithms: ["HS256"],
      });
    } catch {
      return next(new AppError(401, "Invalid or expired token"));
    }

    if (!isAuthenticatedPayload(payload)) {
      return next(new AppError(401, "Invalid token payload"));
    }

    req.user = { id: payload.id, role: payload.role };

    if (allowedRoles.length > 0 && !allowedRoles.includes(payload.role)) {
      return next(new AppError(403, "Forbidden: insufficient permissions"));
    }

    return next();
  };
};

export default authMiddleware;
