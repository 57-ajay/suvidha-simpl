import { BrowserUse } from "browser-use-sdk";
import { env } from "./config.js";

const API = "https://api.browser-use.com/api/v2";
const headers = {
    "Content-Type": "application/json",
    "X-Browser-Use-API-Key": env.API_KEY,
};

let sdk: InstanceType<typeof BrowserUse> | null = null;

export function getSDK() {
    if (!sdk) sdk = new BrowserUse();
    return sdk;
}

export async function createSession() {
    const res = await fetch(`${API}/sessions`, {
        method: "POST",
        headers,
        body: JSON.stringify({ proxy_country_code: env.PROXY_COUNTRY }),
    });
    if (!res.ok) throw new Error(`create session: ${res.status} ${await res.text()}`);
    return res.json() as Promise<{ id: string; liveUrl: string }>;
}

export async function deleteSession(id: string) {
    await fetch(`${API}/sessions/${id}`, { method: "DELETE", headers }).catch(() => { });
}
