import dotenv from "dotenv";
import path from "path";

dotenv.config({
  path: path.join(process.cwd(), ".env"),
});

const getRequiredEnv = (name: "DATABASE_URL" | "JWT_SECRET"): string => {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`${name} is required. Set it in the environment or .env file.`);
  }

  return value;
};

const portValue = process.env.PORT?.trim() || "4000";
const portNumber = Number(portValue);

if (!/^\d+$/.test(portValue) || portNumber > 65535) {
  throw new Error("PORT must be an integer between 0 and 65535.");
}

const jwtExpiresIn = process.env.JWT_EXPIRES_IN?.trim() || "5d";

const config = {
  port: portValue,
  database_url: getRequiredEnv("DATABASE_URL"),
  jwt_secret: getRequiredEnv("JWT_SECRET"),
  jwt_expires_in: jwtExpiresIn,
};

export default config;