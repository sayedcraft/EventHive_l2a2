import app from "./app";
import { connectDB, pool } from "./config/db";
import config from "./config/env";

const closePool = async (): Promise<void> => {
  try {
    await pool.end();
  } catch (error) {
    console.error("Failed to close the database pool:", error);
  }
};

const main = async (): Promise<void> => {
  await connectDB();

  const server = app.listen(config.port, () => {
    console.log(`Server is running on port ${config.port}`);
  });

  server.on("error", (error) => {
    console.error("HTTP server failed to start:", error);
    process.exitCode = 1;
    void closePool();
  });
};

void main().catch(async (error: unknown) => {
  console.error("Application startup failed:", error);
  process.exitCode = 1;
  await closePool();
});


