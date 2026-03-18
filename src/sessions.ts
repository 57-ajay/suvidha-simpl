import type Redis from "ioredis";
import { createSession, deleteSession } from "./client";
import { env, log } from "./config";

const KEY_PREFIX = "session:";
let sessionCounter = 0;

interface Session {
    id: string;
    liveUrl: string;
}

export async function acquire(redis: Redis, forceNew = false): Promise<Session> {
    const key = KEY_PREFIX + "primary";

    if (!forceNew) {
        const cached = await redis.get(key);
        if (cached) {
            await redis.expire(key, env.SESSION_IDLE_TTL);
            return JSON.parse(cached);
        }
    }

    const session = await createSession();
    const data: Session = { id: session.id, liveUrl: session.liveUrl };

    if (forceNew) {
        const overflowKey = KEY_PREFIX + "overflow:" + (++sessionCounter);
        await redis.set(overflowKey, JSON.stringify(data), "EX", env.SESSION_IDLE_TTL);
    } else {
        await redis.set(key, JSON.stringify(data), "EX", env.SESSION_IDLE_TTL);
    }

    log.info({ sessionId: session.id, forceNew }, "session created");
    return data;
}

export async function touch(redis: Redis) {
    const keys = await redis.keys(KEY_PREFIX + "*");
    for (const key of keys) {
        await redis.expire(key, env.SESSION_IDLE_TTL);
    }
}

export async function destroy(redis: Redis) {
    const keys = await redis.keys(KEY_PREFIX + "*");
    for (const key of keys) {
        const cached = await redis.get(key);
        if (!cached) continue;
        const { id } = JSON.parse(cached) as Session;
        await deleteSession(id);
        await redis.del(key);
        log.info({ sessionId: id }, "session destroyed");
    }
}

export async function info(redis: Redis): Promise<Session | null> {
    const cached = await redis.get(KEY_PREFIX + "primary");
    return cached ? JSON.parse(cached) : null;
}
