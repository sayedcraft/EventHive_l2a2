import bcrypt from "bcryptjs";
import type { IUser } from "./auth.interface";
import { pool } from "../../config/db";

const createUserIntoDB = async (payload: IUser) => {
  const { name, email, password, role } = payload;

  if (!name || !email || !password) {
    throw new Error("Name, email, and password are required");
  }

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

  const user = await pool.query(
    `
      SELECT * FROM users WHERE email = $1
    `,
    [email],
  );

  if (user.rowCount === 0) {
    throw new Error("Invalid credentials");
  }

  console.log(user);
};

export const authService = {
  createUserIntoDB,
  loginUserIntoApp,
};
