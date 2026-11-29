import { Pool } from "pg";
import config from ".";

export const pool = new Pool({
  connectionString: config.database_url,
});

export const connectDB = async () => {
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
        `,
    );

    console.log("Database connected successfully");
  } catch (err) {
    console.error("Database connection failed:", err);
  }
};
