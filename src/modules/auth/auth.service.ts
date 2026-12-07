import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { pool } from "../../config/db";
import config from "../../config/env";
import AppError from "../../utils/AppError";
import { USER_ROLE } from "../../types";
import type { IUser } from "./auth.interface";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_ROLES = new Set<string>(Object.values(USER_ROLE));

const createUserIntoDB = async (payload: IUser) => {
  if (!payload || typeof payload !== "object") {
    throw new AppError(400, "Request body is required");
  }

  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const role = payload.role;

  if (!name || !email || !password) {
    throw new AppError(400, "Name, email, and password are required");
  }

  if (!EMAIL_REGEX.test(email)) {
    throw new AppError(400, "Invalid email format");
  }

  if (
    role !== undefined &&
    (typeof role !== "string" || !ALLOWED_ROLES.has(role))
  ) {
    throw new AppError(400, "Role must be either 'attendee' or 'organizer'");
  }

  const existingUser = await pool.query(
    `SELECT id FROM users WHERE email = $1`,
    [email],
  );

  if (existingUser.rows.length > 0) {
    throw new AppError(409, "Email already registered");
  }

  const hashedPass = await bcrypt.hash(password, 10);

  const user = await pool.query(
    `
      INSERT INTO users(name, email, password, role)
      VALUES ($1, $2, $3, COALESCE($4, 'attendee'))
      RETURNING id, name, email, role, created_at, updated_at
    `,
    [name, email, hashedPass, role ?? null],
  );

  return user.rows[0];
};

const loginUserIntoApp = async (payload: {
  email: string;
  password: string;
}) => {
  const email =
    typeof payload?.email === "string"
      ? payload.email.trim().toLowerCase()
      : "";
  const password =
    typeof payload?.password === "string" ? payload.password : "";

  if (!email || !password) {
    throw new AppError(400, "Email and password are required");
  }

  if (!EMAIL_REGEX.test(email)) {
    throw new AppError(400, "Invalid email format");
  }

  const user = await pool.query(
    `SELECT id, name, email, password, role FROM users WHERE email = $1`,
    [email],
  );

  if (user.rowCount === 0) {
    throw new AppError(401, "Invalid email or password");
  }

  const matchPass = await bcrypt.compare(password, user.rows[0].password);

  if (!matchPass) {
    throw new AppError(401, "Invalid email or password");
  }

  const jwtPayload = {
    id: user.rows[0].id,
    role: user.rows[0].role,
  };

  const accessToken = jwt.sign(jwtPayload, config.jwt_secret, {
    expiresIn: (config.jwt_expires_in || "7d") as Exclude<
      SignOptions["expiresIn"],
      undefined
    >,
  });

  const { password: _password, ...safeUser } = user.rows[0];
  return { token: accessToken, user: safeUser };
};

export const authService = {
  createUserIntoDB,
  loginUserIntoApp,
};
