import { pool } from "../../config/db";
import AppError from "../../utils/AppError";
import type { IEvent } from "./event.interface";

const createEventIntoDB = async (payload: IEvent, organizerId: number) => {
  const { title, description, category, date, location, total_seats, price } =
    payload;

  if (
    !title?.trim() ||
    !description?.trim() ||
    !category?.trim() ||
    !date ||
    !location?.trim()
  ) {
    throw new AppError(
      400,
      "title, description, category, date, and location are required",
    );
  }

  if (Number.isNaN(new Date(date).getTime())) {
    throw new AppError(400, "Invalid event date format");
  }

  if (
    typeof total_seats !== "number" ||
    !Number.isInteger(total_seats) ||
    total_seats <= 0
  ) {
    throw new AppError(400, "total_seats must be a positive integer.");
  }

  if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
    throw new AppError(400, "price must be a non-negative number.");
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

const getAllEventsFromDB = async (search?: string) => {
  if (search) {
    const events = await pool.query(
      `
      SELECT * FROM events
      WHERE title ILIKE $1 OR description ILIKE $1
      ORDER BY created_at DESC
    `,
      [`%search%`],
    );

    return events.rows;
  } else {
    const events = await pool.query(`
      SELECT * FROM events ORDER BY created_at DESC
    `);

    return events.rows;
  }
};

const getSingleEventsFromDB = async (id: string) => {
  if (!/^\d+$/.test(id) || Number(id) <= 0) {
    throw new AppError(400, "Invalid event id");
  }

  const event = await pool.query(
    `
      SELECT 
        e.id,
        e.title,
        e.description,
        e.category,
        e.date,
        e.location,
        e.total_seats,
        e.available_seats,
        e.price,
        e.organizer_id,
        json_build_object(
          'id', u.id,
          'name', u.name,
          'email', u.email
        ) AS organizer,
        e.created_at,
        e.updated_at
      FROM events e 
      JOIN users u ON e.organizer_id = u.id 
      WHERE e.id = $1
    `,
    [id],
  );

  if (event.rowCount === 0) {
    throw new AppError(404, "Event not found");
  }

  return event.rows[0];
};

const updateEventOnDB = async (
  payload: Partial<IEvent>,
  id: string,
  organizerId: number,
) => {
  if (!/^\d+$/.test(id) || Number(id) <= 0) {
    throw new AppError(400, "Invalid event id");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const existingEvent = await client.query(
      `
        SELECT * FROM events WHERE id = $1 FOR UPDATE
      `,
      [id],
    );

    if (existingEvent.rowCount === 0) {
      throw new AppError(404, "Event not found");
    }

    if (existingEvent.rows[0].organizer_id !== organizerId) {
      throw new AppError(
        403,
        "Forbidden: you can only update your own events.",
      );
    }

    const allowedFields = [
      "title",
      "description",
      "category",
      "date",
      "location",
      "total_seats",
      "price",
    ] as const;

    const setClauses: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    for (const field of allowedFields) {
      const value = payload[field];

      if (value === undefined) continue;

      if (field === "total_seats") {
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value <= 0
        ) {
          throw new AppError(400, "total_seats must be a positive integer.");
        }

        const soldResult = await client.query(
          `
            SELECT COALESCE(SUM(tickets_booked), 0)::int AS sold
            FROM bookings
            WHERE event_id = $1 AND status = 'confirmed'
          `,
          [id],
        );

        const sold: number = soldResult.rows[0].sold;
        const newAvailableSeats = value - sold;

        if (newAvailableSeats < 0) {
          throw new AppError(
            400,
            `total_seats cannot be less than confirmed tickets already sold (${sold})`,
          );
        }

        setClauses.push(`total_seats = $${paramIndex++}`);
        values.push(value);

        setClauses.push(`available_seats = $${paramIndex++}`);
        values.push(newAvailableSeats);

        continue;
      }

      if (field === "price") {
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
          throw new AppError(400, "price must be a non-negative number.");
        }
      }

      setClauses.push(`${field} = $${paramIndex++}`);
      values.push(value);
    }

    if (setClauses.length === 0) {
      throw new AppError(400, "No valid fields provided to update");
    }

    setClauses.push(`updated_at = NOW()`);
    values.push(id);

    const updatedEvent = await client.query(
      `
        UPDATE events
          SET ${setClauses.join(", ")}
          WHERE id = $${paramIndex}
        RETURNING *
      `,
      values,
    );

    await client.query("COMMIT");
    return updatedEvent.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const deleteEventFromDB = async (id: string, organizerId: number) => {
  if (!/^\d+$/.test(id) || Number(id) <= 0) {
    throw new AppError(400, "Invalid event id");
  }

  const existingEvent = await pool.query(
    `SELECT id, organizer_id FROM events WHERE id = $1`,
    [id],
  );

  if (existingEvent.rowCount === 0) {
    throw new AppError(404, "Event not found");
  }

  if (existingEvent.rows[0].organizer_id !== organizerId) {
    throw new AppError(403, "Forbidden: you can only delete your own events");
  }

  const confirmedBookings = await pool.query(
    `
        SELECT id FROM bookings
        WHERE event_id = $1 AND status = 'confirmed'
        LIMIT 1
      `,
    [id],
  );

  if ((confirmedBookings.rowCount ?? 0) > 0) {
    throw new AppError(400, "Cannot delete event with confirmed bookings");
  }

  await pool.query(`DELETE FROM events WHERE id = $1`, [id]);

  return null;
};

export const eventService = {
  createEventIntoDB,
  getAllEventsFromDB,
  getSingleEventsFromDB,
  updateEventOnDB,
  deleteEventFromDB
};
