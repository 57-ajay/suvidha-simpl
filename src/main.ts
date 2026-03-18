import Redis from "ioredis";
import { env, log } from "./config.js";
import { createApp } from "./server.js";
import { destroy } from "./sessions.js";

const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const app = createApp(redis);

Bun.serve({ port: env.PORT, fetch: app.fetch });
log.info({ port: env.PORT }, "server started");

process.on("SIGTERM", async () => {
    await destroy(redis);
    await redis.quit();
    process.exit(0);
});
