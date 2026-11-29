import app from "./app";
import config from "./config";
import { connectDB } from "./config/db";

const main = async () => {
  await connectDB();
};

main();

app.listen(config.port, () => {
  console.log(`Server is running on port ${config.port}`);
});
