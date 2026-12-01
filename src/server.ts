import app from "./app";
import { connectDB } from "./config/db";
import config from "./config/env";

const main = async () => {
  await connectDB();
  app.listen(config.port, () => {
    console.log(`Server is running on port ${config.port}`);
  });
};

main();


