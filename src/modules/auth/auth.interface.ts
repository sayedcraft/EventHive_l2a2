import type { Role } from "../../types";

export interface IUser {
  name: string;
  email: string;
  password: string;
  role?: Role;
}

export interface ILoginPayload {
  email: string;
  password: string;
}

export interface IAuthUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  created_at?: Date;
  updated_at?: Date;
}

export interface IStoredUser extends IAuthUser {
  password: string;
}

export interface ILoginResponse {
  token: string;
  user: Omit<IStoredUser, "password">;
}
