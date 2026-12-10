import { Pool, type PoolClient } from "pg";
import config from "./env";

export const pool = new Pool({
  connectionString: config.database_url,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});

export const connectDB = async () => {
  let client: PoolClient | undefined;
  let transactionStarted = false;

  try {
    client = await pool.connect();
    await client.query("BEGIN");
    transactionStarted = true;

    await client.query(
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
        `,
    );

    await client.query(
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
    `,
    );

    await client.query(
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
    `,
    );

    await client.query("COMMIT");
    transactionStarted = false;

  } catch (error) {
    console.error("Database initialization failed:", error);

    if (client && transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Database initialization rollback failed:", rollbackError);
      }
    }

    throw error;
  } finally {
    client?.release();
  }

  console.log("Database connected and initialized successfully");
};
