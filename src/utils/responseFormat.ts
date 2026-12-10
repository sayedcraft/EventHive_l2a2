import type { Response } from "express";

type TResponse<T> = {
  statusCode: number;
  success: boolean;
  message: string;
  data?: T | null;
  error?: unknown | null;
};

type TResponseBody<T> = {
  success: boolean;
  message: string;
  data: T | null;
  error: unknown | null;
};

const responseFormat = <T>(res: Response, data: TResponse<T>): void => {
  const body: TResponseBody<T> = {
    success: data.success,
    message: data.message,
    data: data.data ?? null,
    error: data.error ?? null,
  };

  res.status(data.statusCode).json(body);
};

export default responseFormat;