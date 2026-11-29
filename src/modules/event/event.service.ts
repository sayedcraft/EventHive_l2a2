import { pool } from "../../config/db";
import AppError from "../../utils/AppError";
import type { IEvent } from "./event.interface";

const createEventIntoDB = async (payload: IEvent, organizerId: number) => {
  const { title, description, category, date, location, total_seats, price } =
    payload;

  if (
    typeof total_seats !== "number" ||
    !Number.isInteger(total_seats) ||
    total_seats <= 0
  ) {
    throw new AppError(400, "total_seats must be a positive integer (> 0)");
  }

  if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
    throw new AppError(400, "price must be a non-negative number (>= 0)");
  }

  const event = await pool.query(
    `
      INSERT INTO events (
        title,
        description,
        category,
        date,
        location,
        total_seats,
        available_seats,
        price,
        organizer_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8)
      RETURNING *
    `,
    [
      title,
      description,
      category,
      date,
      location,
      total_seats,
      price,
      organizerId,
    ],
  );

  return event.rows[0];
};

export const eventService = {
  createEventIntoDB,
};