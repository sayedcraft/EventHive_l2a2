
      import { createRequire } from 'module';
      const require = createRequire(import.meta.url);
    

// src/app.ts
import express from "express";

// src/modules/auth/auth.route.ts
import { Router } from "express";

// src/utils/responseFormat.ts
var responseFormat = (res, data) => {
  res.status(data.statusCode).send({
    success: data.success,
    message: data.message,
    data: data.data,
    error: data.error
  });
};
var responseFormat_default = responseFormat;

// src/modules/auth/auth.service.ts
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// src/config/db.ts
import { Pool } from "pg";

// src/config/env.ts
import dotenv from "dotenv";
import path from "path";
dotenv.config({
  path: path.join(process.cwd(), ".env")
});
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not defined in .env");
}
if (!process.env.JWT_SECRET) {
  throw new Error("Sectare is not define in env file");
}
var config = {
  port: process.env.PORT || "4000",
  database_url: process.env.DATABASE_URL,
  jwt_secret: process.env.JWT_SECRET,
  jwt_expires_in: process.env.JWT_EXPIRES_IN || "5d"
};
var env_default = config;

// src/config/db.ts
var pool = new Pool({
  connectionString: env_default.database_url
});
var connectDB = async () => {
  try {
    await pool.query(
      `
      CREATE TABLE IF NOT EXISTS users(
          id SERIAL PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          email VARCHAR(255) NOT NULL UNIQUE,
          password TEXT NOT NULL,
          role VARCHAR(25) NOT NULL DEFAULT 'attendee'
          CHECK (role IN ('attendee', 'organizer')),
          created_at TIMESTAMP DEFAULT NOW(),
          updated_at TIMESTAMP DEFAULT NOW()
        )
        `
    );
    await pool.query(
      `
        CREATE TABLE IF NOT EXISTS events (
            id SERIAL PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            description TEXT NOT NULL,
            category VARCHAR(100) NOT NULL,
            date TIMESTAMP NOT NULL,
            location TEXT NOT NULL,
            total_seats INTEGER NOT NULL
              CHECK (total_seats > 0),
            available_seats INTEGER NOT NULL
              CHECK (
                available_seats >= 0
                AND available_seats <= total_seats
              ),
            price NUMERIC(10, 2) NOT NULL
              CHECK (price >= 0),
            organizer_id INTEGER NOT NULL
              REFERENCES users(id),
            created_at TIMESTAMP DEFAULT NOW(),
            updated_at TIMESTAMP DEFAULT NOW()
        );
    `
    );
    await pool.query(
      `
        CREATE TABLE IF NOT EXISTS bookings (
            id SERIAL PRIMARY KEY,
            event_id INTEGER NOT NULL
              REFERENCES events(id) ON DELETE CASCADE,
            attendee_id INTEGER NOT NULL
              REFERENCES users(id),
            tickets_booked INTEGER NOT NULL
              CHECK (tickets_booked > 0),
            total_price NUMERIC(10, 2) NOT NULL
              CHECK (total_price >= 0),
            status VARCHAR(20) NOT NULL DEFAULT 'confirmed'
              CHECK (status IN ('confirmed', 'cancelled')),
            created_at TIMESTAMP NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
    `
    );
    console.log("Database connected successfully");
  } catch (error) {
    console.error("Database connection failed:", error);
  }
};

// src/utils/AppError.ts
var AppError = class _AppError extends Error {
  statusCode;
  isOperational;
  constructor(statusCode, message, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, _AppError.prototype);
  }
};
var AppError_default = AppError;

// src/types/index.ts
var USER_ROLE = {
  attendee: "attendee",
  organizer: "organizer"
};

// src/modules/auth/auth.service.ts
var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var ALLOWED_ROLES = new Set(Object.values(USER_ROLE));
var createUserIntoDB = async (payload) => {
  if (!payload || typeof payload !== "object") {
    throw new AppError_default(400, "Request body is required");
  }
  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const role = payload.role;
  if (!name || !email || !password) {
    throw new AppError_default(400, "Name, email, and password are required");
  }
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError_default(400, "Invalid email format");
  }
  if (role !== void 0 && (typeof role !== "string" || !ALLOWED_ROLES.has(role))) {
    throw new AppError_default(400, "Role must be either 'attendee' or 'organizer'");
  }
  const existingUser = await pool.query(
    `SELECT id FROM users WHERE email = $1`,
    [email]
  );
  if (existingUser.rows.length > 0) {
    throw new AppError_default(409, "Email already registered");
  }
  const hashedPass = await bcrypt.hash(password, 10);
  const user = await pool.query(
    `
      INSERT INTO users(name, email, password, role)
      VALUES ($1, $2, $3, COALESCE($4, 'attendee'))
      RETURNING id, name, email, role, created_at, updated_at
    `,
    [name, email, hashedPass, role ?? null]
  );
  return user.rows[0];
};
var loginUserIntoApp = async (payload) => {
  const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload?.password === "string" ? payload.password : "";
  if (!email || !password) {
    throw new AppError_default(400, "Email and password are required");
  }
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError_default(400, "Invalid email format");
  }
  const user = await pool.query(
    `SELECT id, name, email, password, role FROM users WHERE email = $1`,
    [email]
  );
  if (user.rowCount === 0) {
    throw new AppError_default(401, "Invalid email or password");
  }
  const matchPass = await bcrypt.compare(password, user.rows[0].password);
  if (!matchPass) {
    throw new AppError_default(401, "Invalid email or password");
  }
  const jwtPayload = {
    id: user.rows[0].id,
    role: user.rows[0].role
  };
  const accessToken = jwt.sign(jwtPayload, env_default.jwt_secret, {
    expiresIn: env_default.jwt_expires_in || "7d"
  });
  const { password: _password, ...safeUser } = user.rows[0];
  return { token: accessToken, user: safeUser };
};
var authService = {
  createUserIntoDB,
  loginUserIntoApp
};

// src/modules/auth/auth.controller.ts
var createUser = async (req, res, next) => {
  try {
    const result = await authService.createUserIntoDB(req.body);
    responseFormat_default(res, {
      statusCode: 201,
      success: true,
      message: "User registered successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var loginUser = async (req, res, next) => {
  try {
    const result = await authService.loginUserIntoApp(req.body);
    responseFormat_default(res, {
      statusCode: 200,
      success: true,
      message: "Login successful",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var userController = {
  createUser,
  loginUser
};

// src/modules/auth/auth.route.ts
var router = Router();
router.post("/signup", userController.createUser);
router.post("/login", userController.loginUser);
var authRoute = router;

// src/modules/event/event.route.ts
import { Router as Router2 } from "express";

// src/modules/event/event.service.ts
var createEventIntoDB = async (payload, organizerId) => {
  const { title, description, category, date, location, total_seats, price } = payload;
  if (!title?.trim() || !description?.trim() || !category?.trim() || !date || !location?.trim()) {
    throw new AppError_default(
      400,
      "title, description, category, date, and location are required"
    );
  }
  if (Number.isNaN(new Date(date).getTime())) {
    throw new AppError_default(400, "Invalid event date format");
  }
  if (typeof total_seats !== "number" || !Number.isInteger(total_seats) || total_seats <= 0) {
    throw new AppError_default(400, "total_seats must be a positive integer.");
  }
  if (typeof price !== "number" || !Number.isFinite(price) || price < 0) {
    throw new AppError_default(400, "price must be a non-negative number.");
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
      organizerId
    ]
  );
  return event.rows[0];
};
var getAllEventsFromDB = async (search) => {
  if (search) {
    const events = await pool.query(
      `
      SELECT * FROM events
      WHERE title ILIKE $1 OR description ILIKE $1
      ORDER BY created_at DESC
    `,
      [`%search%`]
    );
    return events.rows;
  } else {
    const events = await pool.query(`
      SELECT * FROM events ORDER BY created_at DESC
    `);
    return events.rows;
  }
};
var getSingleEventsFromDB = async (id) => {
  if (!/^\d+$/.test(id) || Number(id) <= 0) {
    throw new AppError_default(400, "Invalid event id");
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
    [id]
  );
  if (event.rowCount === 0) {
    throw new AppError_default(404, "Event not found");
  }
  return event.rows[0];
};
var updateEventOnDB = async (payload, id, organizerId) => {
  if (!/^\d+$/.test(id) || Number(id) <= 0) {
    throw new AppError_default(400, "Invalid event id");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existingEvent = await client.query(
      `
        SELECT * FROM events WHERE id = $1 FOR UPDATE
      `,
      [id]
    );
    if (existingEvent.rowCount === 0) {
      throw new AppError_default(404, "Event not found");
    }
    if (existingEvent.rows[0].organizer_id !== organizerId) {
      throw new AppError_default(
        403,
        "Forbidden: you can only update your own events."
      );
    }
    const allowedFields = [
      "title",
      "description",
      "category",
      "date",
      "location",
      "total_seats",
      "price"
    ];
    const setClauses = [];
    const values = [];
    let paramIndex = 1;
    for (const field of allowedFields) {
      const value = payload[field];
      if (value === void 0) continue;
      if (field === "total_seats") {
        if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
          throw new AppError_default(400, "total_seats must be a positive integer.");
        }
        const soldResult = await client.query(
          `
            SELECT COALESCE(SUM(tickets_booked), 0)::int AS sold
            FROM bookings
            WHERE event_id = $1 AND status = 'confirmed'
          `,
          [id]
        );
        const sold = soldResult.rows[0].sold;
        const newAvailableSeats = value - sold;
        if (newAvailableSeats < 0) {
          throw new AppError_default(
            400,
            `total_seats cannot be less than confirmed tickets already sold (${sold})`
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
          throw new AppError_default(400, "price must be a non-negative number.");
        }
      }
      setClauses.push(`${field} = $${paramIndex++}`);
      values.push(value);
    }
    if (setClauses.length === 0) {
      throw new AppError_default(400, "No valid fields provided to update");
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
      values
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
var deleteEventFromDB = async (id, organizerId) => {
  if (!/^\d+$/.test(id) || Number(id) <= 0) {
    throw new AppError_default(400, "Invalid event id");
  }
  const existingEvent = await pool.query(
    `SELECT id, organizer_id FROM events WHERE id = $1`,
    [id]
  );
  if (existingEvent.rowCount === 0) {
    throw new AppError_default(404, "Event not found");
  }
  if (existingEvent.rows[0].organizer_id !== organizerId) {
    throw new AppError_default(403, "Forbidden: you can only delete your own events");
  }
  const confirmedBookings = await pool.query(
    `
        SELECT id FROM bookings
        WHERE event_id = $1 AND status = 'confirmed'
        LIMIT 1
      `,
    [id]
  );
  if ((confirmedBookings.rowCount ?? 0) > 0) {
    throw new AppError_default(400, "Cannot delete event with confirmed bookings");
  }
  await pool.query(`DELETE FROM events WHERE id = $1`, [id]);
  return null;
};
var eventService = {
  createEventIntoDB,
  getAllEventsFromDB,
  getSingleEventsFromDB,
  updateEventOnDB,
  deleteEventFromDB
};

// src/modules/event/event.controller.ts
var createEvent = async (req, res, next) => {
  try {
    if (!req.user?.id) {
      throw new AppError_default(401, "Unauthorized");
    }
    const result = await eventService.createEventIntoDB(req.body, req.user.id);
    responseFormat_default(res, {
      statusCode: 201,
      success: true,
      message: "Event created successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var getAllEvents = async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : void 0;
    const result = await eventService.getAllEventsFromDB(search);
    responseFormat_default(res, {
      statusCode: 200,
      success: true,
      message: "Events retrieved successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var getSingleEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await eventService.getSingleEventsFromDB(id);
    responseFormat_default(res, {
      statusCode: 200,
      success: true,
      message: "Event retrieved successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var updateEvent = async (req, res, next) => {
  try {
    if (!req.user?.id) {
      throw new AppError_default(401, "Unauthorized");
    }
    const { id } = req.params;
    const result = await eventService.updateEventOnDB(
      req.body,
      id,
      req.user.id
    );
    responseFormat_default(res, {
      statusCode: 200,
      success: true,
      message: "Event updated successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var deleteEvent = async (req, res, next) => {
  try {
    if (!req.user?.id) {
      throw new AppError_default(401, "Unauthorized");
    }
    const { id } = req.params;
    const result = await eventService.deleteEventFromDB(
      id,
      req.user.id
    );
    responseFormat_default(res, {
      statusCode: 200,
      success: true,
      message: "Event deleted successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var eventController = {
  createEvent,
  getAllEvents,
  getSingleEvent,
  updateEvent,
  deleteEvent
};

// src/middlewares/auth.middleware.ts
import jwt2 from "jsonwebtoken";
var authMiddleware = (...allowedRoles) => {
  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return next(new AppError_default(401, "Authorization token is missing"));
    }
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : authHeader.trim();
    if (!token) {
      return next(new AppError_default(401, "Invalid authorization header"));
    }
    try {
      const decode = jwt2.verify(token, env_default.jwt_secret);
      if (!decode.id || !decode.role) {
        return next(new AppError_default(401, "Invalid token payload"));
      }
      req.user = { id: decode.id, role: decode.role };
      if (allowedRoles.length > 0 && !allowedRoles.includes(decode.role)) {
        return next(new AppError_default(403, "Forbidden: insufficient permissions"));
      }
      next();
    } catch (error) {
      return next(new AppError_default(401, "Invalid or expired token"));
    }
  };
};
var auth_middleware_default = authMiddleware;

// src/modules/event/event.route.ts
var router2 = Router2();
router2.post(
  "/",
  auth_middleware_default(USER_ROLE.organizer),
  eventController.createEvent
);
router2.get("/", eventController.getAllEvents);
router2.get("/:id", eventController.getSingleEvent);
router2.patch(
  "/:id",
  auth_middleware_default(USER_ROLE.organizer),
  eventController.updateEvent
);
router2.delete(
  "/:id",
  auth_middleware_default(USER_ROLE.organizer),
  eventController.deleteEvent
);
var eventRoute = router2;

// src/middlewares/error.middleware.ts
var globalErrorHandler = (err, _req, res, _next) => {
  let statusCode = 500;
  let message = "Internal server error";
  if (err instanceof AppError_default) {
    statusCode = err.statusCode;
    message = err.message;
  } else if (err?.code === "23505") {
    statusCode = 409;
    message = "Email already registered";
  } else if (err instanceof SyntaxError && "body" in err) {
    statusCode = 400;
    message = "Invalid JSON payload";
  } else if (err?.code === "22P02") {
    statusCode = 400;
    message = "Invalid ID format";
  } else if (err instanceof Error) {
    message = err.message || message;
  }
  responseFormat_default(res, {
    statusCode,
    success: false,
    message,
    error: statusCode === 500 ? "Internal server error" : void 0
  });
};
var error_middleware_default = globalErrorHandler;

// src/modules/booking/booking.route.ts
import { Router as Router3 } from "express";

// src/modules/booking/booking.service.ts
var addBookingToDB = async (payload, userId) => {
  const { event_id, tickets_booked } = payload;
  if (typeof event_id !== "number" || !Number.isInteger(event_id) || event_id <= 0) {
    throw new AppError_default(400, "Event id must be a positive integer");
  }
  if (typeof tickets_booked !== "number" || !Number.isInteger(tickets_booked) || tickets_booked <= 0) {
    throw new AppError_default(400, "Tickets booked must be a positive integer");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const event = await client.query(
      `
            SELECT price, organizer_id, date, available_seats 
            FROM events 
            WHERE id = $1
            FOR UPDATE
       `,
      [event_id]
    );
    if (event.rowCount === 0) {
      throw new AppError_default(404, "Event not found");
    }
    if (event.rows[0].organizer_id === userId) {
      throw new AppError_default(403, "Organizers cannot book their own events.");
    }
    if (new Date(event.rows[0].date).getTime() <= Date.now()) {
      throw new AppError_default(400, "Event date has already passed.");
    }
    if (event.rows[0].available_seats < tickets_booked) {
      throw new AppError_default(400, "Sold Out / Insufficient seats.");
    }
    const total_price = Number(event.rows[0].price * tickets_booked).toFixed(2);
    const available_seats = event.rows[0].available_seats - tickets_booked;
    await client.query(
      `
        UPDATE events 
            SET available_seats = $1,
            updated_at = NOW()
        WHERE id = $2
    `,
      [available_seats, event_id]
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
      [event_id, userId, tickets_booked, total_price]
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
var getBookingsFromDB = async (userId) => {
  const bookings = await pool.query(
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
    [userId]
  );
  return bookings.rows;
};
var cancelBookingOnDB = async (userId, bookingId) => {
  if (!/^\d+$/.test(bookingId) || Number(bookingId) <= 0) {
    throw new AppError_default(400, "Invalid booking id.");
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
      [bookingId]
    );
    if (booking.rowCount === 0) {
      throw new AppError_default(404, "Booking not found.");
    }
    const row = booking.rows[0];
    if (row.attendee_id !== userId) {
      throw new AppError_default(403, "You are forbidden");
    }
    if (row.status === "cancelled") {
      throw new AppError_default(409, "This booking has already been cancelled.");
    }
    if (new Date(row.event_date).getTime() <= Date.now()) {
      throw new AppError_default(
        400,
        "Booking cannot be cancelled after the event has started."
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
      [bookingId]
    );
    await client.query(
      `
            UPDATE events
            SET available_seats = available_seats + $1,
                updated_at = NOW()
            WHERE id = $2
          `,
      [row.tickets_booked, row.event_id]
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
var bookingService = {
  addBookingToDB,
  getBookingsFromDB,
  cancelBookingOnDB
};

// src/modules/booking/booking.controller.ts
var addBooking = async (req, res, next) => {
  try {
    if (!req.user?.id) {
      throw new AppError_default(401, "Unauthorized");
    }
    const result = await bookingService.addBookingToDB(req.body, req.user.id);
    responseFormat_default(res, {
      statusCode: 201,
      success: true,
      message: "Tickets booked successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var getBookings = async (req, res, next) => {
  try {
    if (!req.user?.id) {
      throw new AppError_default(401, "Unauthorized");
    }
    const result = await bookingService.getBookingsFromDB(req.user.id);
    responseFormat_default(res, {
      statusCode: 200,
      success: true,
      message: "Bookings retrieved successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var cancelBooking = async (req, res, next) => {
  try {
    if (!req.user?.id) {
      throw new AppError_default(401, "Unauthorized");
    }
    const { id } = req.params;
    const result = await bookingService.cancelBookingOnDB(
      req.user.id,
      id
    );
    responseFormat_default(res, {
      statusCode: 200,
      success: true,
      message: "Booking cancelled successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var bookingController = {
  addBooking,
  getBookings,
  cancelBooking
};

// src/modules/booking/booking.route.ts
var router3 = Router3();
router3.post(
  "/",
  auth_middleware_default(USER_ROLE.attendee, USER_ROLE.organizer),
  bookingController.addBooking
);
router3.get(
  "/",
  auth_middleware_default(USER_ROLE.attendee, USER_ROLE.organizer),
  bookingController.getBookings
);
router3.patch(
  "/:id/cancel",
  auth_middleware_default(USER_ROLE.attendee, USER_ROLE.organizer),
  bookingController.cancelBooking
);
var bookingRoute = router3;

// src/app.ts
var app = express();
app.use(express.json());
app.use("/api/v1/auth", authRoute);
app.use("/api/v1/events", eventRoute);
app.use("/api/v1/bookings", bookingRoute);
app.get("/", (req, res) => {
  res.status(200).send("EventHive is running live...");
});
app.use(error_middleware_default);
var app_default = app;

// src/server.ts
var main = async () => {
  await connectDB();
  app_default.listen(env_default.port, () => {
    console.log(`Server is running on port ${env_default.port}`);
  });
};
main();
//# sourceMappingURL=server.js.map