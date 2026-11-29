import { Pool } from "pg";
import config from ".";

export const pool = new Pool({
  connectionString: config.database_url,
});


export const connectDB = async () => {
  try {
    const res = await pool.query("SELECT NOW()");
    console.log("Database connected:", res.rows[0].now);
  } catch (err) {
    console.error("Database connection failed:", err);
  }
};