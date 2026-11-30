import { pool } from "../../config/db";
import AppError from "../../utils/AppError";

const addBookingToDB = async (
  payload: {
    event_id: number;
    tickets_booked: number;
  },
  userId: number,
) => {
  const { event_id, tickets_booked } = payload;

  if (
    typeof event_id !== "number" ||
    !Number.isInteger(event_id) ||
    event_id <= 0
  ) {
    throw new AppError(400, "Event id must be a positive integer.");
  }

  if (
    typeof tickets_booked !== "number" ||
    !Number.isInteger(tickets_booked) ||
    tickets_booked <= 0
  ) {
    throw new AppError(400, "Tickets booked must be a positive integer.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const event = await pool.query(
      `
            SELECT price, organizer_id, date, available_seats 
            FROM events 
            WHERE id = $1
            FOR UPDATE
       `,
      [event_id],
    );

    if (event.rowCount === 0) {
      throw new AppError(404, "Event not found.");
    }

    if (event.rows[0].organizer_id === userId) {
      throw new AppError(403, "Organizers cannot book their own events.");
    }

    if (event.rows[0].date < Date.now()) {
      throw new AppError(400, "Event date has already passed.");
    }

    if (event.rows[0].available_seats < tickets_booked) {
      throw new AppError(400, "Sold Out / Insufficient seats.");
    }

    const total_price = event.rows[0].price * tickets_booked;
    const available_seats = event.rows[0].available_seats - tickets_booked;

    await client.query(
      `
        UPDATE events 
            SET available_seats = $1,
            updated_at = NOW()
        WHERE id = $2
    `,
      [available_seats, event_id],
    );

    const booking = await client.query(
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
      [event_id, userId, tickets_booked, total_price],
    );

    await client.query("COMMIT");

    return booking.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

const getBookingsFromDB = async (userId: number) => {
  const bookings = await pool.query(
    `
            SELECT 
                b.event_id,
                json_build_object(
                    e.id,
                    e.title,
                    e.date,
                    e.location
                ) AS event,
                b.tickets_booked,
                b.total_price,
                b.status,
                b.created_at
            FROM bookings b
            JOIN events e
            ON b.event_id = e.id
            WHERE attendee_id = $1
        `,
    [userId],
  );

  if (bookings.rowCount === 0) {
    throw new AppError(404, "No bookings found.");
  }

  return bookings.rows;
};

const cancelBookingOnDB = async (userId: number, bookingId: string) => {
  if (!/^\d+$/.test(bookingId) || Number(bookingId) <= 0) {
    throw new AppError(400, "Invalid booking id.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const booking = await client.query(
      `
            SELECT
              b.id,
              b.event_id,
              b.attendee_id,
              b.tickets_booked,
              b.status,
              e.date AS event_date
            FROM bookings b
            JOIN events e ON b.event_id = e.id
            WHERE b.id = $1
            FOR UPDATE OF b, e
          `,
      [bookingId],
    );

    if (booking.rowCount === 0) {
      throw new AppError(404, "Booking not found.");
    }

    const row = booking.rows[0];

    if (row.attendee_id !== userId) {
      throw new AppError(403, "You are forbidden.");
    }

    if (row.status === "cancelled") {
      throw new AppError(409, "This booking has already been cancelled.");
    }

    if (new Date(row.event_date).getTime() <= Date.now()) {
      throw new AppError(
        400,
        "Booking cannot be cancelled after the event has started.",
      );
    }

    const updatedBooking = await client.query(
      `
            UPDATE bookings
            SET status = 'cancelled',
                updated_at = NOW()
            WHERE id = $1
            RETURNING *
          `,
      [bookingId],
    );

    await client.query(
      `
            UPDATE events
            SET available_seats = available_seats + $1,
                updated_at = NOW()
            WHERE id = $2
          `,
      [row.tickets_booked, row.event_id],
    );

    await client.query("COMMIT");
    return updatedBooking.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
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
