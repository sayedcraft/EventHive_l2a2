import type { NextFunction, Request, Response } from "express";
import type { Role } from "../types";
import AppError from "../utils/AppError";
import jwt, { type JwtPayload } from "jsonwebtoken";
import config from "../config/env";

const authMiddleware = (...allowedRoles: Role[]) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    //   console.log("from auth middleware: ", req.headers.authorization);

    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return next(new AppError(401, "Authorization token is missing"));
    }

    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : authHeader.trim();

    //   console.log(token);

    if (!token) {
      return next(new AppError(401, "Invalid authorization header"));
    }

    try {
      const decode = jwt.verify(token, config.jwt_secret) as JwtPayload;

      if (!decode.id || !decode.role) {
        return next(new AppError(401, "Invalid authorization header"));
      }

      req.user = { id: decode.id, role: decode.role };

      if (allowedRoles.length > 0 && !allowedRoles.includes(decode.role)) {
        return next(new AppError(403, "Forbidden: insufficient permissions"));
      }

      next();
    } catch (error) {
      return next(new AppError(401, "Invalid or expired token"));
    }
  };
};

export default authMiddleware;