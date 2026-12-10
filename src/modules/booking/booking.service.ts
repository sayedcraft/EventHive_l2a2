import { pool } from "../../config/db";
import AppError from "../../utils/AppError";
import type {
  IBooking,
  IBookingWithEvent,
  ICreateBookingPayload,
} from "./booking.interface";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parseCreatePayload = (payload: unknown): ICreateBookingPayload => {
  if (!isRecord(payload)) {
    throw new AppError(400, "Request body is required");
  }

  const { event_id: eventId, tickets_booked: ticketsBooked } = payload;

  if (
    typeof eventId !== "number" ||
    !Number.isSafeInteger(eventId) ||
    eventId <= 0 ||
    eventId > 2_147_483_647
  ) {
    throw new AppError(400, "Event id must be a positive integer");
  }

  if (
    typeof ticketsBooked !== "number" ||
    !Number.isSafeInteger(ticketsBooked) ||
    ticketsBooked <= 0 ||
    ticketsBooked > 2_147_483_647
  ) {
    throw new AppError(400, "Tickets booked must be a positive integer");
  }

  return { event_id: eventId, tickets_booked: ticketsBooked };
};

const parseBookingId = (bookingId: string): number => {
  if (!/^\d+$/.test(bookingId)) {
    throw new AppError(400, "Invalid booking id.");
  }

  const id = Number(bookingId);
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2_147_483_647) {
    throw new AppError(400, "Invalid booking id.");
  }

  return id;
};

const addBookingToDB = async (
  payload: unknown,
  userId: number,
): Promise<IBooking> => {
  const { event_id: eventId, tickets_booked: ticketsBooked } =
    parseCreatePayload(payload);
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const eventResult = await client.query<{
      price: string;
      organizer_id: number;
      date: Date;
      total_seats: number;
      available_seats: number;
    }>(
      `
        SELECT price, organizer_id, date, total_seats, available_seats
        FROM events
        WHERE id = $1
        FOR UPDATE
      `,
      [eventId],
    );
    const event = eventResult.rows[0];

    if (!event) {
      throw new AppError(404, "Event not found");
    }

    if (event.organizer_id === userId) {
      throw new AppError(403, "Organizers cannot book their own events.");
    }

    if (event.date.getTime() <= Date.now()) {
      throw new AppError(400, "Event date has already passed.");
    }

    if (
      event.available_seats < 0 ||
      event.available_seats > event.total_seats
    ) {
      throw new AppError(409, "Event seat availability is inconsistent.");
    }

    if (event.available_seats < ticketsBooked) {
      throw new AppError(400, "Sold Out / Insufficient seats.");
    }

    const availableSeats = event.available_seats - ticketsBooked;
    const seatUpdate = await client.query<{ available_seats: number }>(
      `
        UPDATE events
        SET available_seats = $1,
            updated_at = NOW()
        WHERE id = $2
          AND available_seats = $3
          AND $1 >= 0
          AND $1 <= total_seats
        RETURNING available_seats
      `,
      [availableSeats, eventId, event.available_seats],
    );

    if (!seatUpdate.rows[0]) {
      throw new AppError(409, "Event seat availability changed. Please retry.");
    }

    const totalPrice = (Number(event.price) * ticketsBooked).toFixed(2);
    const bookingResult = await client.query<IBooking>(
      `
        INSERT INTO bookings (
          event_id,
          attendee_id,
          tickets_booked,
          total_price,
          status
        )
        VALUES ($1, $2, $3, $4, 'confirmed')
        RETURNING *
      `,
      [eventId, userId, ticketsBooked, totalPrice],
    );
    const booking = bookingResult.rows[0];

    if (!booking) {
      throw new Error("Booking creation did not return the created booking");
    }

    await client.query("COMMIT");
    transactionStarted = false;
    return booking;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Booking creation rollback failed:", rollbackError);
      }
    }

    throw error;
  } finally {
    client.release();
  }
};

const getBookingsFromDB = async (
  userId: number,
): Promise<IBookingWithEvent[]> => {
  const result = await pool.query<IBookingWithEvent>(
    `
      SELECT
        b.id,
        json_build_object(
          'id', e.id,
          'title', e.title,
          'date', e.date,
          'location', e.location
        ) AS event,
        b.tickets_booked,
        b.total_price,
        b.status,
        b.created_at
      FROM bookings b
      JOIN events e ON b.event_id = e.id
      WHERE b.attendee_id = $1
      ORDER BY b.created_at DESC
    `,
    [userId],
  );

  return result.rows;
};

const cancelBookingOnDB = async (
  userId: number,
  bookingId: string,
): Promise<IBooking> => {
  const id = parseBookingId(bookingId);
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const bookingReference = await client.query<{ event_id: number }>(
      "SELECT event_id FROM bookings WHERE id = $1",
      [id],
    );
    const reference = bookingReference.rows[0];

    if (!reference) {
      throw new AppError(404, "Booking not found.");
    }

    const eventResult = await client.query<{
      date: Date;
      total_seats: number;
      available_seats: number;
    }>(
      `
        SELECT date, total_seats, available_seats
        FROM events
        WHERE id = $1
        FOR UPDATE
      `,
      [reference.event_id],
    );
    const event = eventResult.rows[0];

    if (!event) {
      throw new AppError(404, "Booking not found.");
    }

    const bookingResult = await client.query<IBooking>(
      "SELECT * FROM bookings WHERE id = $1 FOR UPDATE",
      [id],
    );
    const booking = bookingResult.rows[0];

    if (!booking) {
      throw new AppError(404, "Booking not found.");
    }

    if (booking.attendee_id !== userId) {
      throw new AppError(403, "You are forbidden");
    }

    if (booking.status !== "confirmed") {
      throw new AppError(409, "This booking has already been cancelled.");
    }

    if (event.date.getTime() <= Date.now()) {
      throw new AppError(
        400,
        "Booking cannot be cancelled after the event has started.",
      );
    }

    const restoredSeats = event.available_seats + booking.tickets_booked;
    if (
      event.available_seats < 0 ||
      restoredSeats > event.total_seats
    ) {
      throw new AppError(
        409,
        "Restoring these tickets would exceed event capacity.",
      );
    }

    const cancelledResult = await client.query<IBooking>(
      `
        UPDATE bookings
        SET status = 'cancelled',
            updated_at = NOW()
        WHERE id = $1 AND status = 'confirmed'
        RETURNING *
      `,
      [id],
    );
    const cancelledBooking = cancelledResult.rows[0];

    if (!cancelledBooking) {
      throw new AppError(409, "This booking has already been cancelled.");
    }

    const seatUpdate = await client.query<{ available_seats: number }>(
      `
        UPDATE events
        SET available_seats = $1,
            updated_at = NOW()
        WHERE id = $2
          AND $1 >= 0
          AND $1 <= total_seats
        RETURNING available_seats
      `,
      [restoredSeats, reference.event_id],
    );

    if (!seatUpdate.rows[0]) {
      throw new AppError(
        409,
        "Restoring these tickets would exceed event capacity.",
      );
    }

    await client.query("COMMIT");
    transactionStarted = false;
    return cancelledBooking;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Booking cancellation rollback failed:", rollbackError);
      }
    }

    throw error;
  } finally {
    client.release();
  }
};

export const bookingService = {
  addBookingToDB,
  getBookingsFromDB,
  cancelBookingOnDB,
};
