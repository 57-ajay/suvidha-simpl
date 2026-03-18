import type Redis from "ioredis";
import { getSDK } from "./client";
import { touch, acquire } from "./sessions";
import { env, log } from "./config";

const JOB_PREFIX = "job:";
const RESUME_PREFIX = "resume:";
const MAX_QUEUE_PER_SESSION = 5;

export interface Job {
    id: string;
    state: "queued" | "running" | "waiting_human" | "completed" | "failed";
    liveUrl: string;
    sessionId: string;
    buTaskId?: string;
    result?: unknown;
    error?: string;
}

interface PendingJob {
    jobId: string;
    prompt: string;
    allowedDomains?: string[];
}

interface SessionQueue {
    sessionId: string;
    liveUrl: string;
    jobs: PendingJob[];
    busy: boolean;
}

const sessions: SessionQueue[] = [];

export async function getJob(redis: Redis, jobId: string): Promise<Job | null> {
    const raw = await redis.get(JOB_PREFIX + jobId);
    return raw ? JSON.parse(raw) : null;
}

async function setJob(redis: Redis, job: Job) {
    await redis.set(JOB_PREFIX + job.id, JSON.stringify(job), "EX", 3600);
}

export async function resumeJob(redis: Redis, jobId: string) {
    await redis.set(RESUME_PREFIX + jobId, "1", "EX", 600);
}

export async function runJob(
    redis: Redis,
    jobId: string,
    sessionId: string,
    liveUrl: string,
    prompt: string,
    allowedDomains?: string[],
) {
    // Find a session queue that isn't full
    let sq = sessions.find((s) => s.jobs.length < MAX_QUEUE_PER_SESSION);

    if (!sq) {
        // All existing queues are full or none exist — use the provided session
        // If sessions already exist, create a fresh one
        if (sessions.length > 0) {
            const fresh = await acquire(redis, true);
            sq = { sessionId: fresh.id, liveUrl: fresh.liveUrl, jobs: [], busy: false };
        } else {
            sq = { sessionId: sessionId, liveUrl: liveUrl, jobs: [], busy: false };
        }
        sessions.push(sq);
    }

    const job: Job = {
        id: jobId,
        state: "queued",
        liveUrl: sq.liveUrl,
        sessionId: sq.sessionId,
    };
    await setJob(redis, job);

    sq.jobs.push({ jobId, prompt, allowedDomains });
    drain(redis, sq);

    return { sessionId: sq.sessionId, liveUrl: sq.liveUrl };
}

async function drain(redis: Redis, sq: SessionQueue) {
    if (sq.busy) return;
    sq.busy = true;

    while (sq.jobs.length > 0) {
        const item = sq.jobs.shift()!;
        const job: Job = {
            id: item.jobId,
            state: "running",
            liveUrl: sq.liveUrl,
            sessionId: sq.sessionId,
        };
        await setJob(redis, job);

        try {
            await executeTask(redis, job, item.prompt, item.allowedDomains);
        } catch (err) {
            job.state = "failed";
            job.error = err instanceof Error ? err.message : String(err);
            await setJob(redis, job);
            log.error({ jobId: job.id, error: job.error }, "job failed");
        }
    }

    sq.busy = false;

    // Clean up empty session queues
    const idx = sessions.indexOf(sq);
    if (idx !== -1 && sq.jobs.length === 0) {
        sessions.splice(idx, 1);
    }
}

async function executeTask(
    redis: Redis,
    job: Job,
    prompt: string,
    allowedDomains?: string[],
) {
    const sdk = getSDK();

    const params: Record<string, unknown> = {
        task: prompt,
        session_id: job.sessionId,
    };
    if (allowedDomains) params.allowed_domains = allowedDomains;

    const created = await sdk.tasks.create(params as any);
    job.buTaskId = (created as any).id;
    await setJob(redis, job);
    log.info({ jobId: job.id, buTaskId: job.buTaskId }, "task created");

    const result = await pollTask(redis, job);
    const output = String(result.output ?? result.error ?? "");

    if (needsHuman(output)) {
        log.info({ jobId: job.id }, "agent needs human intervention");
        await waitForHuman(redis, job);

        job.state = "running";
        await setJob(redis, job);

        const continuePrompt =
            "The human operator has completed the OTP entry or CAPTCHA. " +
            "The browser should now show updated results on the current page. " +
            "Continue the remaining workflow from where you left off. " +
            "Here is the original task for context:\n\n" + prompt;

        await executeTask(redis, job, continuePrompt, allowedDomains);
        return;
    }

    if (result.status === "failed" || result.status === "stopped") {
        job.state = "failed";
        job.error = output || "task failed";
        await setJob(redis, job);
        log.error({ jobId: job.id, error: job.error }, "job failed");
        return;
    }

    job.state = "completed";
    job.result = result.output;
    await setJob(redis, job);
    log.info({ jobId: job.id }, "job completed");
}

async function pollTask(redis: Redis, job: Job): Promise<any> {
    const sdk = getSDK();

    while (true) {
        await Bun.sleep(3000);
        await touch(redis);

        const status = await sdk.tasks.retrieve(job.buTaskId!) as any;
        log.debug({ jobId: job.id, status: status.status });

        if (["finished", "failed", "stopped"].includes(status.status)) {
            return status;
        }
    }
}

async function waitForHuman(redis: Redis, job: Job) {
    job.state = "waiting_human";
    await setJob(redis, job);
    log.info({ jobId: job.id }, "waiting for human");

    const key = RESUME_PREFIX + job.id;
    const deadline = Date.now() + env.HUMAN_WAIT_SECONDS * 1000;

    while (Date.now() < deadline) {
        const val = await redis.get(key);
        if (val) {
            await redis.del(key);
            log.info({ jobId: job.id }, "human intervention done");
            return;
        }
        await Bun.sleep(2000);
    }

    throw new Error("human intervention timed out");
}

function needsHuman(text: string): boolean {
    return /otp.*(required|needed|waiting)|captcha.*(help|failed|human|needs)|waiting.*human|cannot.*solve|stop.*waiting|waiting for human/i.test(text);
}
