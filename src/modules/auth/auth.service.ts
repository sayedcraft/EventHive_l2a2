import bcrypt from "bcryptjs";
import type { IUser } from "./auth.interface";
import { pool } from "../../config/db";
import jwt, { type SignOptions } from "jsonwebtoken";
import config from "../../config/env";
import AppError from "../../utils/AppError";
import { USER_ROLE } from "../../types";

const createUserIntoDB = async (payload: IUser) => {
  const { name, email, password, role } = payload;

  if (!name || !email || !password) {
return new AppError(400, "Name, email, and password are required");
  }

  const existingUser = await pool.query(
    `SELECT id FROM users WHERE email = $1`,
    [email],
  );

  if (existingUser.rows.length > 0) {
    throw new AppError(409, "Email already registered");
  }

  const allowed_roles = new Set<string>(Object.values(USER_ROLE));

  if (
    role !== undefined &&
    (typeof role !== "string" || !allowed_roles.has(role))
  ) {
    throw new AppError(400, "Role must be either 'attendee' or 'organizer'");  }

  const hashedPass = await bcrypt.hash(password, 10);

  const user = await pool.query(
    `
      INSERT INTO users(name, email, password, role) 
      VALUES ($1, $2, $3, COALESCE($4, 'attendee'))
      RETURNING *
    `,
    [name, email, hashedPass, role],
  );

  delete user.rows[0].password;
  return user.rows[0];
};

const loginUserIntoApp = async (payload: {
  email: string;
  password: string;
}) => {
  const { email, password } = payload;
  if (!email || !password) {
    throw new AppError(400, "Email and password are required");
  }

  const user = await pool.query(
    `
      SELECT * FROM users WHERE email = $1
    `,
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

  delete user.rows[0].password;
  delete user.rows[0].created_at;
  delete user.rows[0].updated_at;
  return { token: accessToken, user: user.rows[0] };
};

export const authService = {
  createUserIntoDB,
  loginUserIntoApp,
};
