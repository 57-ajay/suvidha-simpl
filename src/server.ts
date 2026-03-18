import { Hono } from "hono";
import type Redis from "ioredis";
import { getTask, listTasks } from "./tasks/registry";
import { acquire, destroy, info } from "./sessions";
import { runJob, getJob, resumeJob } from "./jobs";

import "./tasks/challan-settlement";

let jobCounter = 0;

export function createApp(redis: Redis) {
    const app = new Hono();

    app.post("/api/run", async (c) => {
        const body = await c.req.json<{ taskId: string; params: Record<string, string> }>();
        const { taskId, params } = body;

        const task = getTask(taskId);
        if (!task) return c.json({ error: `unknown task: ${taskId}` }, 404);

        const missing = task.requiredParams.filter((k) => !params[k]);
        if (missing.length) return c.json({ error: `missing: ${missing.join(", ")}` }, 400);

        const session = await acquire(redis);
        const jobId = String(++jobCounter);
        const prompt = task.buildPrompt(params);

        const actual = await runJob(redis, jobId, session.id, session.liveUrl, prompt, task.domains);

        return c.json({
            jobId,
            sessionId: actual.sessionId,
            liveUrl: actual.liveUrl,
        });
    });

    app.get("/api/jobs/:id", async (c) => {
        const job = await getJob(redis, c.req.param("id"));
        if (!job) return c.json({ error: "not found" }, 404);
        return c.json(job);
    });

    app.post("/api/jobs/:id/resume", async (c) => {
        await resumeJob(redis, c.req.param("id"));
        return c.json({ ok: true });
    });

    app.get("/api/session", async (c) => {
        const s = await info(redis);
        return c.json(s ?? { active: false });
    });

    app.delete("/api/session", async (c) => {
        await destroy(redis);
        return c.json({ ok: true });
    });

    app.get("/api/tasks", (c) => c.json(listTasks()));

    return app;
}
