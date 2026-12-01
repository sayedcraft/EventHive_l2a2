import dotenv from "dotenv";
import path from "path";

dotenv.config({
  path: path.join(process.cwd(), ".env"),
});

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not defined in .env");
}


if (!process.env.JWT_SECRET) {
  throw new Error("Sectare is not define in env file");
}

const config = {
  port: process.env.PORT || "4000",
  database_url: process.env.DATABASE_URL,
  jwt_secret: process.env.JWT_SECRET,
  jwt_expires_in: process.env.JWT_EXPIRES_IN || "5d",
};

export default config;