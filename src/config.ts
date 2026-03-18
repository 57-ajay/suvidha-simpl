import pino from "pino";

export const env = {
  API_KEY: process.env.BROWSER_USE_API_KEY ?? "",
  REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
  PORT: Number(process.env.PORT ?? 3000),
  PROXY_COUNTRY: process.env.PROXY_COUNTRY ?? "in",
  SESSION_IDLE_TTL: Number(process.env.SESSION_IDLE_TTL ?? 600),
  HUMAN_WAIT_SECONDS: Number(process.env.HUMAN_WAIT_SECONDS ?? 180),
  LOG_LEVEL: process.env.LOG_LEVEL ?? "info",
};

if (!env.API_KEY) {
  console.error("BROWSER_USE_API_KEY is required");
  process.exit(1);
}

export const log = pino({ level: env.LOG_LEVEL });
