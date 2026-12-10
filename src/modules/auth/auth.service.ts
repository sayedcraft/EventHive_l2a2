import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { pool } from "../../config/db";
import config from "../../config/env";
import { USER_ROLE, type Role } from "../../types";
import AppError from "../../utils/AppError";
import type {
  IAuthUser,
  ILoginPayload,
  ILoginResponse,
  IStoredUser,
  IUser,
} from "./auth.interface";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_ROLES: ReadonlySet<string> = new Set(Object.values(USER_ROLE));

const isRole = (value: unknown): value is Role =>
  typeof value === "string" && ALLOWED_ROLES.has(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isUniqueViolation = (error: unknown): boolean =>
  isRecord(error) && error.code === "23505";

const parseSignupPayload = (payload: unknown): IUser => {
  if (!isRecord(payload)) {
    throw new AppError(400, "Request body is required");
  }

  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const email =
    typeof payload.email === "string"
      ? payload.email.trim().toLowerCase()
      : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const role = payload.role;

  if (!name || !email || !password) {
    throw new AppError(400, "Name, email, and password are required");
  }

  if (!EMAIL_REGEX.test(email)) {
    throw new AppError(400, "Invalid email format");
  }

  if (role !== undefined && !isRole(role)) {
    throw new AppError(400, "Role must be either 'attendee' or 'organizer'");
  }

  return {
    name,
    email,
    password,
    ...(role === undefined ? {} : { role }),
  };
};

const parseLoginPayload = (payload: unknown): ILoginPayload => {
  const body = isRecord(payload) ? payload : {};
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    throw new AppError(400, "Email and password are required");
  }

  if (!EMAIL_REGEX.test(email)) {
    throw new AppError(400, "Invalid email format");
  }

  return { email, password };
};

const createUserIntoDB = async (payload: unknown): Promise<IAuthUser> => {
  const { name, email, password, role } = parseSignupPayload(payload);

  const existingUser = await pool.query<{ id: number }>(
    "SELECT id FROM users WHERE email = $1",
    [email],
  );

  if (existingUser.rows.length > 0) {
    throw new AppError(409, "Email already registered");
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  try {
    const result = await pool.query<IAuthUser>(
      `
        INSERT INTO users(name, email, password, role)
        VALUES ($1, $2, $3, COALESCE($4, 'attendee'))
        RETURNING id, name, email, role, created_at, updated_at
      `,
      [name, email, hashedPassword, role ?? null],
    );

    const user = result.rows[0];
    if (!user) {
      throw new Error("User registration did not return the created user");
    }

    return user;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, "Email already registered");
    }

    throw error;
  }
};

const loginUserIntoApp = async (
  payload: unknown,
): Promise<ILoginResponse> => {
  const { email, password } = parseLoginPayload(payload);
  const result = await pool.query<IStoredUser>(
    `
      SELECT id, name, email, password, role
      FROM users
      WHERE email = $1
    `,
    [email],
  );

  const user = result.rows[0];
  if (!user) {
    throw new AppError(401, "Invalid email or password");
  }

  const passwordMatches = await bcrypt.compare(password, user.password);
  if (!passwordMatches) {
    throw new AppError(401, "Invalid email or password");
  }

  const token = jwt.sign(
    { id: user.id, role: user.role },
    config.jwt_secret,
    {
      expiresIn: config.jwt_expires_in as Exclude<
        SignOptions["expiresIn"],
        undefined
      >,
    },
  );

  const { password: _password, ...safeUser } = user;
  return { token, user: safeUser };
};

export const authService = {
  createUserIntoDB,
  loginUserIntoApp,
};
