import { pool } from "../../config/db";
import AppError from "../../utils/AppError";
import type {
  IEvent,
  IEventDetails,
  IEventRecord,
} from "./event.interface";

const TEXT_FIELDS = [
  "title",
  "description",
  "category",
  "location",
] as const;

type EventUpdate =
  | { field: (typeof TEXT_FIELDS)[number] | "date"; value: string }
  | { field: "total_seats" | "price"; value: number };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const isValidDate = (value: string): boolean =>
  Number.isFinite(new Date(value).getTime());

const parseCreatePayload = (payload: unknown): IEvent => {
  if (!isRecord(payload)) {
    throw new AppError(400, "Request body is required");
  }

  const { title, description, category, date, location } = payload;

  if (
    !isNonEmptyString(title) ||
    !isNonEmptyString(description) ||
    !isNonEmptyString(category) ||
    date === undefined ||
    date === null ||
    date === "" ||
    !isNonEmptyString(location)
  ) {
    throw new AppError(
      400,
      "title, description, category, date, and location are required",
    );
  }

  if (typeof date !== "string" || !date.trim() || !isValidDate(date)) {
    throw new AppError(400, "Invalid event date format");
  }

  const { total_seats: totalSeats, price } = payload;

  if (
    typeof totalSeats !== "number" ||
    !Number.isInteger(totalSeats) ||
    totalSeats <= 0
  ) {
    throw new AppError(400, "total_seats must be a positive integer.");
  }

  if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
    throw new AppError(400, "price must be a non-negative number.");
  }

  return {
    title,
    description,
    category,
    date,
    location,
    total_seats: totalSeats,
    price,
  };
};

const parseUpdatePayload = (payload: unknown): EventUpdate[] => {
  if (!isRecord(payload)) {
    throw new AppError(400, "No valid fields provided to update");
  }

  const updates: EventUpdate[] = [];

  for (const field of TEXT_FIELDS) {
    const value = payload[field];
    if (value === undefined) continue;

    if (!isNonEmptyString(value)) {
      throw new AppError(400, `${field} must be a non-empty string.`);
    }

    updates.push({ field, value });
  }

  const date = payload.date;
  if (date !== undefined) {
    if (typeof date !== "string" || !date.trim() || !isValidDate(date)) {
      throw new AppError(400, "Invalid event date format");
    }

    updates.push({ field: "date", value: date });
  }

  const totalSeats = payload.total_seats;
  if (totalSeats !== undefined) {
    if (
      typeof totalSeats !== "number" ||
      !Number.isInteger(totalSeats) ||
      totalSeats <= 0
    ) {
      throw new AppError(400, "total_seats must be a positive integer.");
    }

    updates.push({ field: "total_seats", value: totalSeats });
  }

  const price = payload.price;
  if (price !== undefined) {
    if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
      throw new AppError(400, "price must be a non-negative number.");
    }

    updates.push({ field: "price", value: price });
  }

  if (updates.length === 0) {
    throw new AppError(400, "No valid fields provided to update");
  }

  return updates;
};

const parseEventId = (id: string): number => {
  if (!/^\d+$/.test(id)) {
    throw new AppError(400, "Invalid event id");
  }

  const eventId = Number(id);
  if (
    !Number.isSafeInteger(eventId) ||
    eventId <= 0 ||
    eventId > 2_147_483_647
  ) {
    throw new AppError(400, "Invalid event id");
  }

  return eventId;
};

const createEventIntoDB = async (
  payload: unknown,
  organizerId: number,
): Promise<IEventRecord> => {
  const eventData = parseCreatePayload(payload);
  const result = await pool.query<IEventRecord>(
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
      eventData.title,
      eventData.description,
      eventData.category,
      eventData.date,
      eventData.location,
      eventData.total_seats,
      eventData.price,
      organizerId,
    ],
  );

  const event = result.rows[0];
  if (!event) {
    throw new Error("Event creation did not return the created event");
  }

  return event;
};

const getAllEventsFromDB = async (
  search?: string,
): Promise<IEventRecord[]> => {
  const searchTerm = search?.trim();

  if (searchTerm) {
    const result = await pool.query<IEventRecord>(
      `
        SELECT * FROM events
        WHERE title ILIKE $1 OR description ILIKE $1
        ORDER BY created_at DESC
      `,
      [`%${searchTerm}%`],
    );

    return result.rows;
  }

  const result = await pool.query<IEventRecord>(
    "SELECT * FROM events ORDER BY created_at DESC",
  );
  return result.rows;
};

const getSingleEventsFromDB = async (
  id: string,
): Promise<IEventDetails> => {
  const eventId = parseEventId(id);
  const result = await pool.query<IEventDetails>(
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
    [eventId],
  );

  const event = result.rows[0];
  if (!event) {
    throw new AppError(404, "Event not found");
  }

  return event;
};

const updateEventOnDB = async (
  payload: unknown,
  id: string,
  organizerId: number,
): Promise<IEventRecord> => {
  const eventId = parseEventId(id);
  const updates = parseUpdatePayload(payload);
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const existingResult = await client.query<IEventRecord>(
      "SELECT * FROM events WHERE id = $1 FOR UPDATE",
      [eventId],
    );
    const existingEvent = existingResult.rows[0];

    if (!existingEvent) {
      throw new AppError(404, "Event not found");
    }

    if (existingEvent.organizer_id !== organizerId) {
      throw new AppError(
        403,
        "Forbidden: you can only update your own events.",
      );
    }

    const assignments: string[] = [];
    const values: (string | number)[] = [];

    for (const update of updates) {
      assignments.push(`${update.field} = $${values.length + 1}`);
      values.push(update.value);

      if (update.field === "total_seats") {
        const soldResult = await client.query<{ sold: number }>(
          `
            SELECT COALESCE(SUM(tickets_booked), 0)::int AS sold
            FROM bookings
            WHERE event_id = $1 AND status = 'confirmed'
          `,
          [eventId],
        );
        const sold = soldResult.rows[0]?.sold;

        if (sold === undefined) {
          throw new Error("Confirmed ticket count query returned no result");
        }

        const availableSeats = update.value - sold;
        if (availableSeats < 0) {
          throw new AppError(
            400,
            `total_seats cannot be less than confirmed tickets already sold (${sold})`,
          );
        }

        assignments.push(`available_seats = $${values.length + 1}`);
        values.push(availableSeats);
      }
    }

    assignments.push("updated_at = NOW()");
    values.push(eventId);

    const updatedResult = await client.query<IEventRecord>(
      `
        UPDATE events
        SET ${assignments.join(", ")}
        WHERE id = $${values.length}
        RETURNING *
      `,
      values,
    );
    const updatedEvent = updatedResult.rows[0];

    if (!updatedEvent) {
      throw new Error("Event update did not return the updated event");
    }

    await client.query("COMMIT");
    transactionStarted = false;
    return updatedEvent;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Event update rollback failed:", rollbackError);
      }
    }

    throw error;
  } finally {
    client.release();
  }
};

const deleteEventFromDB = async (
  id: string,
  organizerId: number,
): Promise<null> => {
  const eventId = parseEventId(id);
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const existingResult = await client.query<{
      id: number;
      organizer_id: number;
    }>(
      "SELECT id, organizer_id FROM events WHERE id = $1 FOR UPDATE",
      [eventId],
    );
    const event = existingResult.rows[0];

    if (!event) {
      throw new AppError(404, "Event not found");
    }

    if (event.organizer_id !== organizerId) {
      throw new AppError(403, "Forbidden: you can only delete your own events");
    }

    const confirmedBooking = await client.query<{ id: number }>(
      `
        SELECT id FROM bookings
        WHERE event_id = $1 AND status = 'confirmed'
        LIMIT 1
      `,
      [eventId],
    );

    if (confirmedBooking.rows.length > 0) {
      throw new AppError(400, "Cannot delete event with confirmed bookings");
    }

    await client.query("DELETE FROM events WHERE id = $1", [eventId]);
    await client.query("COMMIT");
    transactionStarted = false;

    return null;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Event deletion rollback failed:", rollbackError);
      }
    }

    throw error;
  } finally {
    client.release();
  }
};

export const eventService = {
  createEventIntoDB,
  getAllEventsFromDB,
  getSingleEventsFromDB,
  updateEventOnDB,
  deleteEventFromDB,
};
