import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import type { Application } from "express";
import dotenv from "dotenv";
import jwt from "jsonwebtoken";
import type { Pool } from "pg";
import type { Role } from "../src/types";

type TestUser = {
  id: number;
  email: string;
  role: Role;
};

type ApiReply = {
  status: number;
  body: Record<string, unknown>;
};

type RequestOptions = {
  method?: string;
  token?: string;
  body?: unknown;
};

const runId = randomUUID().replace(/-/g, "");
const emailPrefix = `eventhive-${runId}-`;
const eventTitlePrefix = `EventHiveTest-${runId}-`;

let dbPool: Pool | undefined;
let httpServer: Server | undefined;
let baseUrl = "";
let jwtSecret = "";
let organizer: TestUser;
let otherOrganizer: TestUser;
let attendee: TestUser;
let otherAttendee: TestUser;
let organizerToken = "";
let otherOrganizerToken = "";
let attendeeToken = "";
let otherAttendeeToken = "";
let mainEventId = 0;

const asRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected an object");
  }

  return value as Record<string, unknown>;
};

const numberField = (record: Record<string, unknown>, key: string): number => {
  const value = record[key];
  if (typeof value !== "number") {
    throw new Error(`${key} should be a number`);
  }

  return value;
};

const dataRecord = (reply: ApiReply): Record<string, unknown> =>
  asRecord(reply.body.data);

const api = async (
  path: string,
  options: RequestOptions = {},
): Promise<ApiReply> => {
  const headers: Record<string, string> = {};
  const init: RequestInit = {
    method: options.method ?? "GET",
    headers,
  };

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  if ("body" in options) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }

  const response = await fetch(`${baseUrl}${path}`, init);
  const parsed: unknown = JSON.parse(await response.text());

  return { status: response.status, body: asRecord(parsed) };
};

const listen = (app: Application): Promise<Server> =>
  new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1");
    server.once("error", reject);
    server.once("listening", () => {
      server.off("error", reject);
      resolve(server);
    });
  });

const createFixtureUser = async (
  label: string,
  role: Role,
): Promise<TestUser> => {
  if (!dbPool) throw new Error("Database pool is not initialized");

  const email = `${emailPrefix}${label}@example.test`;
  const result = await dbPool.query<{ id: number }>(
    `
      INSERT INTO users (name, email, password, role)
      VALUES ($1, $2, $3, $4)
      RETURNING id
    `,
    [label, email, "test-fixture-password-hash", role],
  );
  const row = result.rows[0];
  if (!row) throw new Error("Test user insert returned no row");

  return { id: row.id, email, role };
};

const tokenFor = (user: TestUser): string =>
  jwt.sign({ id: user.id, role: user.role }, jwtSecret, {
    expiresIn: "1h",
  });

const createEvent = async (
  title: string,
  token = organizerToken,
  totalSeats = 10,
  date = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  price = 12.5,
): Promise<Record<string, unknown>> => {
  const reply = await api("/api/v1/events", {
    method: "POST",
    token,
    body: {
      title,
      description: "Integration test event",
      category: "Testing",
      date,
      location: "Test venue",
      total_seats: totalSeats,
      price,
    },
  });

  assert.equal(reply.status, 201);
  const event = dataRecord(reply);
  numberField(event, "id");
  return event;
};

const expectPgCode = async (
  statement: string,
  values: unknown[],
  expectedCode: string,
): Promise<void> => {
  if (!dbPool) throw new Error("Database pool is not initialized");

  let caughtError: unknown;
  try {
    await dbPool.query(statement, values);
  } catch (error) {
    caughtError = error;
  }

  assert.ok(caughtError, `Expected PostgreSQL error ${expectedCode}`);
  assert.equal(asRecord(caughtError).code, expectedCode);
};

before(async () => {
  dotenv.config();

  const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
  if (!testDatabaseUrl) {
    throw new Error(
      "TEST_DATABASE_URL must point to a dedicated disposable test database",
    );
  }

  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.JWT_SECRET = `eventhive-test-${runId}`;

  const database = await import("../src/config/db");
  dbPool = database.pool;
  await database.connectDB();

  const [{ default: app }, configModule] = await Promise.all([
    import("../src/app"),
    import("../src/config/env"),
  ]);
  jwtSecret = configModule.default.jwt_secret;

  httpServer = await listen(app);
  const address = httpServer.address();
  if (!address || typeof address === "string") {
    throw new Error("Test HTTP server has no TCP address");
  }

  baseUrl = `http://127.0.0.1:${address.port}`;

  organizer = await createFixtureUser("organizer", "organizer");
  otherOrganizer = await createFixtureUser("other-organizer", "organizer");
  attendee = await createFixtureUser("attendee", "attendee");
  otherAttendee = await createFixtureUser("other-attendee", "attendee");

  organizerToken = tokenFor(organizer);
  otherOrganizerToken = tokenFor(otherOrganizer);
  attendeeToken = tokenFor(attendee);
  otherAttendeeToken = tokenFor(otherAttendee);
});

after(async () => {
  const server = httpServer;
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  const pool = dbPool;
  if (!pool) return;

  try {
    await pool.query("DELETE FROM events WHERE title LIKE $1", [
      `${eventTitlePrefix}%`,
    ]);
    await pool.query("DELETE FROM users WHERE email LIKE $1", [
      `${emailPrefix}%`,
    ]);

    const remainingEvents = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM events WHERE title LIKE $1",
      [`${eventTitlePrefix}%`],
    );
    const remainingUsers = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM users WHERE email LIKE $1",
      [`${emailPrefix}%`],
    );
    assert.equal(remainingEvents.rows[0]?.count, "0");
    assert.equal(remainingUsers.rows[0]?.count, "0");
  } finally {
    await pool.end();
  }
});

test("health, CORS, invalid JSON, and unknown routes", async () => {
  const health = await fetch(`${baseUrl}/`);
  assert.equal(health.status, 200);
  assert.equal(await health.text(), "EventHive is running live...");

  const preflight = await fetch(`${baseUrl}/api/v1/events`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://client.example.test",
      "Access-Control-Request-Method": "POST",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

  const invalidJson = await fetch(`${baseUrl}/api/v1/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  assert.equal(invalidJson.status, 400);
  const invalidJsonBody = asRecord(JSON.parse(await invalidJson.text()));
  assert.equal(invalidJsonBody.message, "Invalid JSON payload");

  const unknownRoute = await api("/api/v1/not-a-route");
  assert.equal(unknownRoute.status, 404);
  assert.equal(unknownRoute.body.success, false);
  assert.equal(unknownRoute.body.message, "Route not found");
  assert.equal(unknownRoute.body.data, null);
  assert.equal(unknownRoute.body.error, null);
});

test("signup, duplicate email, login, and validation", async () => {
  const email = `${emailPrefix}signup@example.test`;
  const password = "integration-test-password";
  const signup = await api("/api/v1/auth/signup", {
    method: "POST",
    body: { name: "Signup Test", email: ` ${email.toUpperCase()} `, password },
  });

  assert.equal(signup.status, 201);
  const user = dataRecord(signup);
  assert.equal(user.email, email);
  assert.equal(user.role, "attendee");
  assert.equal(Object.hasOwn(user, "password"), false);

  const duplicate = await api("/api/v1/auth/signup", {
    method: "POST",
    body: { name: "Duplicate", email: email.toUpperCase(), password },
  });
  assert.equal(duplicate.status, 409);

  const missingFields = await api("/api/v1/auth/signup", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(missingFields.status, 400);

  const invalidRole = await api("/api/v1/auth/signup", {
    method: "POST",
    body: { name: "Invalid Role", email: `${emailPrefix}bad-role@example.test`, password, role: "admin" },
  });
  assert.equal(invalidRole.status, 400);

  const organizerSignup = await api("/api/v1/auth/signup", {
    method: "POST",
    body: {
      name: "Organizer Signup",
      email: `${emailPrefix}signup-organizer@example.test`,
      password,
      role: "organizer",
    },
  });
  assert.equal(organizerSignup.status, 201);
  assert.equal(dataRecord(organizerSignup).role, "organizer");

  const login = await api("/api/v1/auth/login", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(login.status, 200);
  assert.equal(typeof dataRecord(login).token, "string");
  assert.equal(
    Object.hasOwn(asRecord(dataRecord(login).user), "password"),
    false,
  );

  const wrongPassword = await api("/api/v1/auth/login", {
    method: "POST",
    body: { email, password: "wrong-password" },
  });
  assert.equal(wrongPassword.status, 401);

  const missingLoginFields = await api("/api/v1/auth/login", {
    method: "POST",
    body: { email },
  });
  assert.equal(missingLoginFields.status, 400);
});

test("JWT rejection and route authorization", async () => {
  const noToken = await api("/api/v1/bookings");
  assert.equal(noToken.status, 401);

  const unauthorizedEvent = await api("/api/v1/events", {
    method: "POST",
    body: {},
  });
  assert.equal(unauthorizedEvent.status, 401);

  const invalidToken = await api("/api/v1/bookings", {
    token: "invalid.jwt.token",
  });
  assert.equal(invalidToken.status, 401);

  const expiredToken = jwt.sign(
    { id: attendee.id, role: "attendee" },
    jwtSecret,
    { expiresIn: "-1s" },
  );
  const expired = await api("/api/v1/bookings", { token: expiredToken });
  assert.equal(expired.status, 401);

  const attendeeCreate = await api("/api/v1/events", {
    method: "POST",
    token: attendeeToken,
    body: {},
  });
  assert.equal(attendeeCreate.status, 403);
});

test("event creation, public retrieval, search, updates, and deletion", async () => {
  const missingFields = await api("/api/v1/events", {
    method: "POST",
    token: organizerToken,
    body: { title: "Missing fields" },
  });
  assert.equal(missingFields.status, 400);

  const invalidDate = await api("/api/v1/events", {
    method: "POST",
    token: organizerToken,
    body: {
      title: "Invalid date",
      description: "Test",
      category: "Test",
      date: "not-a-date",
      location: "Test",
      total_seats: 2,
      price: 1,
    },
  });
  assert.equal(invalidDate.status, 400);

  const invalidSeats = await api("/api/v1/events", {
    method: "POST",
    token: organizerToken,
    body: {
      title: "Invalid seats",
      description: "Test",
      category: "Test",
      date: new Date(Date.now() + 86_400_000).toISOString(),
      location: "Test",
      total_seats: 0,
      price: 1,
    },
  });
  assert.equal(invalidSeats.status, 400);

  const invalidPrice = await api("/api/v1/events", {
    method: "POST",
    token: organizerToken,
    body: {
      title: "Invalid price",
      description: "Test",
      category: "Test",
      date: new Date(Date.now() + 86_400_000).toISOString(),
      location: "Test",
      total_seats: 2,
      price: -1,
    },
  });
  assert.equal(invalidPrice.status, 400);

  const title = `${eventTitlePrefix}SearchToken`;
  const event = await createEvent(title);
  mainEventId = numberField(event, "id");
  assert.equal(event.available_seats, 10);
  assert.equal(event.organizer_id, organizer.id);

  const list = await api("/api/v1/events");
  assert.equal(list.status, 200);
  assert.ok(
    (list.body.data as unknown[]).some(
      (row) => numberField(asRecord(row), "id") === mainEventId,
    ),
  );

  const single = await api(`/api/v1/events/${mainEventId}`);
  assert.equal(single.status, 200);
  const organizerInfo = asRecord(dataRecord(single).organizer);
  assert.equal(organizerInfo.id, organizer.id);
  assert.equal(organizerInfo.email, organizer.email);

  const search = await api(
    `/api/v1/events?search=${encodeURIComponent("SearchToken")}`,
  );
  assert.equal(search.status, 200);
  assert.ok(
    (search.body.data as unknown[]).some(
      (row) => numberField(asRecord(row), "id") === mainEventId,
    ),
  );

  const noSearchMatch = await api(
    `/api/v1/events?search=${encodeURIComponent(`absent-${runId}`)}`,
  );
  assert.deepEqual(noSearchMatch.body.data, []);

  const invalidId = await api("/api/v1/events/not-an-id");
  assert.equal(invalidId.status, 400);

  const updated = await api(`/api/v1/events/${mainEventId}`, {
    method: "PATCH",
    token: organizerToken,
    body: { title: `${title}-Updated`, description: "Updated description" },
  });
  assert.equal(updated.status, 200);
  assert.equal(dataRecord(updated).title, `${title}-Updated`);

  const invalidUpdate = await api(`/api/v1/events/${mainEventId}`, {
    method: "PATCH",
    token: organizerToken,
    body: { price: -2 },
  });
  assert.equal(invalidUpdate.status, 400);

  const nonOwnerUpdate = await api(`/api/v1/events/${mainEventId}`, {
    method: "PATCH",
    token: otherOrganizerToken,
    body: { title: "Not owned" },
  });
  assert.equal(nonOwnerUpdate.status, 403);

  const nonOwnerDelete = await api(`/api/v1/events/${mainEventId}`, {
    method: "DELETE",
    token: otherOrganizerToken,
  });
  assert.equal(nonOwnerDelete.status, 403);

  const removableEvent = await createEvent(
    `${eventTitlePrefix}Removable`,
    organizerToken,
    1,
  );
  const removableId = numberField(removableEvent, "id");
  const deleted = await api(`/api/v1/events/${removableId}`, {
    method: "DELETE",
    token: organizerToken,
  });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.data, null);

  const missingAfterDelete = await api(`/api/v1/events/${removableId}`);
  assert.equal(missingAfterDelete.status, 404);
});

test("database constraints and foreign keys", async () => {
  if (!dbPool) throw new Error("Database pool is not initialized");

  await expectPgCode(
    "INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4)",
    ["Duplicate fixture", attendee.email, "unused", "attendee"],
    "23505",
  );

  await expectPgCode(
    "INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4)",
    ["Invalid role", `${emailPrefix}db-invalid-role@example.test`, "unused", "admin"],
    "23514",
  );

  const eventInsert = `
    INSERT INTO events (
      title, description, category, date, location,
      total_seats, available_seats, price, organizer_id
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
  `;
  const baseValues = [
    `${eventTitlePrefix}Constraint`,
    "Constraint check",
    "Test",
    new Date(Date.now() + 86_400_000).toISOString(),
    "Test venue",
  ];

  await expectPgCode(
    eventInsert,
    [...baseValues, 0, 0, 1, organizer.id],
    "23514",
  );
  await expectPgCode(
    eventInsert,
    [...baseValues, 2, -1, 1, organizer.id],
    "23514",
  );
  await expectPgCode(
    eventInsert,
    [...baseValues, 2, 3, 1, organizer.id],
    "23514",
  );
  await expectPgCode(
    eventInsert,
    [...baseValues, 2, 2, 1, -1],
    "23503",
  );

  const bookingInsert = `
    INSERT INTO bookings (
      event_id, attendee_id, tickets_booked, total_price, status
    )
    VALUES ($1, $2, $3, $4, $5)
  `;
  await expectPgCode(
    bookingInsert,
    [-1, attendee.id, 1, 0, "confirmed"],
    "23503",
  );
  await expectPgCode(
    bookingInsert,
    [mainEventId, -1, 1, 0, "confirmed"],
    "23503",
  );
  await expectPgCode(
    bookingInsert,
    [mainEventId, attendee.id, 1, 0, "invalid"],
    "23514",
  );
});

test("booking access, ticket accounting, cancellation, and rollback", async () => {
  if (!dbPool) throw new Error("Database pool is not initialized");

  const invalidEventId = await api("/api/v1/bookings", {
    method: "POST",
    token: attendeeToken,
    body: { event_id: "invalid", tickets_booked: 1 },
  });
  assert.equal(invalidEventId.status, 400);

  const invalidQuantity = await api("/api/v1/bookings", {
    method: "POST",
    token: attendeeToken,
    body: { event_id: mainEventId, tickets_booked: 0 },
  });
  assert.equal(invalidQuantity.status, 400);

  const ownEventBooking = await api("/api/v1/bookings", {
    method: "POST",
    token: organizerToken,
    body: { event_id: mainEventId, tickets_booked: 1 },
  });
  assert.equal(ownEventBooking.status, 403);

  const attendeeBooking = await api("/api/v1/bookings", {
    method: "POST",
    token: attendeeToken,
    body: { event_id: mainEventId, tickets_booked: 2 },
  });
  assert.equal(attendeeBooking.status, 201);
  const attendeeBookingData = dataRecord(attendeeBooking);
  assert.equal(attendeeBookingData.status, "confirmed");
  assert.equal(attendeeBookingData.total_price, "25.00");

  const insufficientSeats = await api("/api/v1/bookings", {
    method: "POST",
    token: attendeeToken,
    body: { event_id: mainEventId, tickets_booked: 9 },
  });
  assert.equal(insufficientSeats.status, 400);

  const organizerBooking = await api("/api/v1/bookings", {
    method: "POST",
    token: otherOrganizerToken,
    body: { event_id: mainEventId, tickets_booked: 1 },
  });
  assert.equal(organizerBooking.status, 201);
  assert.equal(dataRecord(organizerBooking).total_price, "12.50");

  const resizeEvent = await api(`/api/v1/events/${mainEventId}`, {
    method: "PATCH",
    token: organizerToken,
    body: { total_seats: 8 },
  });
  assert.equal(resizeEvent.status, 200);
  assert.equal(dataRecord(resizeEvent).available_seats, 5);

  const reduceBelowSold = await api(`/api/v1/events/${mainEventId}`, {
    method: "PATCH",
    token: organizerToken,
    body: { total_seats: 2 },
  });
  assert.equal(reduceBelowSold.status, 400);

  const ownerBookings = await api("/api/v1/bookings", {
    token: attendeeToken,
  });
  assert.equal(ownerBookings.status, 200);
  assert.equal((ownerBookings.body.data as unknown[]).length, 1);

  const otherUsersBookings = await api("/api/v1/bookings", {
    token: otherAttendeeToken,
  });
  assert.equal(otherUsersBookings.status, 200);
  assert.deepEqual(otherUsersBookings.body.data, []);

  const unauthenticatedCancel = await api(
    `/api/v1/bookings/${numberField(attendeeBookingData, "id")}/cancel`,
    { method: "PATCH" },
  );
  assert.equal(unauthenticatedCancel.status, 401);

  const nonOwnerCancel = await api(
    `/api/v1/bookings/${numberField(attendeeBookingData, "id")}/cancel`,
    { method: "PATCH", token: otherAttendeeToken },
  );
  assert.equal(nonOwnerCancel.status, 403);

  const deleteWithConfirmed = await api(`/api/v1/events/${mainEventId}`, {
    method: "DELETE",
    token: organizerToken,
  });
  assert.equal(deleteWithConfirmed.status, 400);

  const cancelledAttendeeBooking = await api(
    `/api/v1/bookings/${numberField(attendeeBookingData, "id")}/cancel`,
    { method: "PATCH", token: attendeeToken },
  );
  assert.equal(cancelledAttendeeBooking.status, 200);
  assert.equal(dataRecord(cancelledAttendeeBooking).status, "cancelled");

  const duplicateCancellation = await api(
    `/api/v1/bookings/${numberField(attendeeBookingData, "id")}/cancel`,
    { method: "PATCH", token: attendeeToken },
  );
  assert.equal(duplicateCancellation.status, 409);

  const restoredAfterFirstCancel = await api(
    `/api/v1/events/${mainEventId}`,
  );
  assert.equal(dataRecord(restoredAfterFirstCancel).available_seats, 7);

  const cancelledOrganizerBooking = await api(
    `/api/v1/bookings/${numberField(dataRecord(organizerBooking), "id")}/cancel`,
    { method: "PATCH", token: otherOrganizerToken },
  );
  assert.equal(cancelledOrganizerBooking.status, 200);

  const restoredAfterAllCancels = await api(
    `/api/v1/events/${mainEventId}`,
  );
  assert.equal(dataRecord(restoredAfterAllCancels).available_seats, 8);

  const deletedEvent = await api(`/api/v1/events/${mainEventId}`, {
    method: "DELETE",
    token: organizerToken,
  });
  assert.equal(deletedEvent.status, 200);

  const cascadedBookings = await dbPool.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM bookings WHERE event_id = $1",
    [mainEventId],
  );
  assert.equal(cascadedBookings.rows[0]?.count, "0");

  const pastEvent = await createEvent(
    `${eventTitlePrefix}Past`,
    organizerToken,
    2,
    new Date(Date.now() - 86_400_000).toISOString(),
  );
  const pastBooking = await api("/api/v1/bookings", {
    method: "POST",
    token: attendeeToken,
    body: { event_id: numberField(pastEvent, "id"), tickets_booked: 1 },
  });
  assert.equal(pastBooking.status, 400);

  const cancellationEvent = await createEvent(
    `${eventTitlePrefix}CancellationAfterStart`,
    organizerToken,
    3,
  );
  const cancellationEventId = numberField(cancellationEvent, "id");
  const bookingBeforeStart = await api("/api/v1/bookings", {
    method: "POST",
    token: attendeeToken,
    body: { event_id: cancellationEventId, tickets_booked: 1 },
  });
  assert.equal(bookingBeforeStart.status, 201);

  const markEventStarted = await api(
    `/api/v1/events/${cancellationEventId}`,
    {
      method: "PATCH",
      token: organizerToken,
      body: { date: new Date(Date.now() - 1_000).toISOString() },
    },
  );
  assert.equal(markEventStarted.status, 200);

  const cancellationAfterStart = await api(
    `/api/v1/bookings/${numberField(dataRecord(bookingBeforeStart), "id")}/cancel`,
    { method: "PATCH", token: attendeeToken },
  );
  assert.equal(cancellationAfterStart.status, 400);

  const capacityEvent = await createEvent(
    `${eventTitlePrefix}CapacityGuard`,
    organizerToken,
    3,
  );
  const capacityEventId = numberField(capacityEvent, "id");
  const capacityBooking = await api("/api/v1/bookings", {
    method: "POST",
    token: attendeeToken,
    body: { event_id: capacityEventId, tickets_booked: 1 },
  });
  assert.equal(capacityBooking.status, 201);
  const capacityBookingId = numberField(dataRecord(capacityBooking), "id");

  await dbPool.query(
    "UPDATE events SET available_seats = total_seats WHERE id = $1",
    [capacityEventId],
  );
  const overCapacityCancel = await api(
    `/api/v1/bookings/${capacityBookingId}/cancel`,
    { method: "PATCH", token: attendeeToken },
  );
  assert.equal(overCapacityCancel.status, 409);

  const bookingAfterRejectedCancel = await dbPool.query<{
    status: string;
  }>("SELECT status FROM bookings WHERE id = $1", [capacityBookingId]);
  assert.equal(bookingAfterRejectedCancel.rows[0]?.status, "confirmed");

  await dbPool.query(
    "UPDATE events SET available_seats = total_seats - 1 WHERE id = $1",
    [capacityEventId],
  );
  const capacityCancel = await api(
    `/api/v1/bookings/${capacityBookingId}/cancel`,
    { method: "PATCH", token: attendeeToken },
  );
  assert.equal(capacityCancel.status, 200);

  const rollbackEvent = await createEvent(
    `${eventTitlePrefix}Rollback`,
    organizerToken,
    3,
  );
  const rollbackEventId = numberField(rollbackEvent, "id");
  let missingUserId = 2_147_483_647;
  while (
    (await dbPool.query("SELECT id FROM users WHERE id = $1", [missingUserId]))
      .rows.length > 0
  ) {
    missingUserId -= 1;
  }

  const missingUserToken = jwt.sign(
    { id: missingUserId, role: "attendee" },
    jwtSecret,
    { expiresIn: "1h" },
  );
  const failedInsert = await api("/api/v1/bookings", {
    method: "POST",
    token: missingUserToken,
    body: { event_id: rollbackEventId, tickets_booked: 1 },
  });
  assert.equal(failedInsert.status, 409);

  const rollbackState = await api(`/api/v1/events/${rollbackEventId}`);
  assert.equal(dataRecord(rollbackState).available_seats, 3);
  const rollbackBookings = await dbPool.query(
    "SELECT id FROM bookings WHERE event_id = $1",
    [rollbackEventId],
  );
  assert.equal(rollbackBookings.rows.length, 0);
});

test("simultaneous booking requests cannot oversell", async () => {
  if (!dbPool) throw new Error("Database pool is not initialized");

  const event = await createEvent(
    `${eventTitlePrefix}Concurrent`,
    organizerToken,
    5,
  );
  const eventId = numberField(event, "id");

  const results = await Promise.all([
    api("/api/v1/bookings", {
      method: "POST",
      token: attendeeToken,
      body: { event_id: eventId, tickets_booked: 4 },
    }),
    api("/api/v1/bookings", {
      method: "POST",
      token: otherAttendeeToken,
      body: { event_id: eventId, tickets_booked: 4 },
    }),
  ]);

  assert.deepEqual(
    results.map((result) => result.status).sort((a, b) => a - b),
    [201, 400],
  );

  const eventAfter = await api(`/api/v1/events/${eventId}`);
  assert.equal(dataRecord(eventAfter).available_seats, 1);

  const bookings = await dbPool.query<{ sold: number }>(
    `
      SELECT COALESCE(SUM(tickets_booked), 0)::int AS sold
      FROM bookings
      WHERE event_id = $1 AND status = 'confirmed'
    `,
    [eventId],
  );
  assert.equal(bookings.rows[0]?.sold, 4);
});

test("all surviving test events maintain seat consistency", async () => {
  if (!dbPool) throw new Error("Database pool is not initialized");

  const result = await dbPool.query<{
    id: number;
    total_seats: number;
    available_seats: number;
    confirmed_tickets: number;
  }>(
    `
      SELECT
        e.id,
        e.total_seats,
        e.available_seats,
        COALESCE(
          SUM(b.tickets_booked) FILTER (WHERE b.status = 'confirmed'),
          0
        )::int AS confirmed_tickets
      FROM events e
      LEFT JOIN bookings b ON b.event_id = e.id
      WHERE e.title LIKE $1
      GROUP BY e.id
    `,
    [`${eventTitlePrefix}%`],
  );

  assert.ok(result.rows.length > 0);
  for (const event of result.rows) {
    assert.ok(event.available_seats >= 0);
    assert.ok(event.available_seats <= event.total_seats);
    assert.equal(
      event.available_seats,
      event.total_seats - event.confirmed_tickets,
      `seat accounting mismatch for event ${event.id}`,
    );
  }
});
