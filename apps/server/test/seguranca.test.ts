import { env, SELF } from "cloudflare:test";
import { importJWK, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { FLOOD_MAX } from "../src/room";

// D-74: limites por IP e por conta, antiflood na sala e cabeçalhos de segurança da API.
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const token = async (sub: string) =>
  new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: "teste" }).setSubject(sub).setIssuer(`${env.SUPABASE_URL}/auth/v1`)
    .setAudience("authenticated").setExpirationTime("1h").sign(await importJWK(JSON.parse(env.TEST_PRIVATE_JWK!), "ES256"));
const de = (ip: string, init: RequestInit = {}) => ({ ...init, headers: { ...(init.headers as Record<string, string>), "cf-connecting-ip": ip } });

describe("segurança", () => {
  it("API responde com cabeçalhos de segurança e sem detalhes de infraestrutura", async () => {
    const r = await SELF.fetch("https://x/health", de("198.51.100.1"));
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(await r.json()).toEqual({ ok: true }); // não revela o ambiente
  });

  it("limite por IP: passa de 120/min → 429; outro IP segue normal", async () => {
    let ultimo = 0;
    for (let i = 0; i < 121; i++) ultimo = (await SELF.fetch("https://x/stats", de("203.0.113.9"))).status;
    expect(ultimo).toBe(429);
    expect((await SELF.fetch("https://x/stats", de("203.0.113.10"))).status).toBe(200);
  });

  it("limite por conta: /spectate repetido 31×/min → 429, mesmo trocando de IP", async () => {
    const auth = { method: "POST", headers: { authorization: `Bearer ${await token("seg-espectador")}` } };
    const status: number[] = [];
    for (let i = 0; i < 31; i++) status.push((await SELF.fetch("https://x/spectate", de(`192.0.2.${i + 1}`, auth))).status);
    expect(status.slice(0, 30).every((s) => s !== 429)).toBe(true);
    expect(status[30]).toBe(429);
  });

  it("antiflood: a mensagem além do limite na janela é recusada", async () => {
    const t = await token("seg-flood");
    const { code } = await (await SELF.fetch("https://x/rooms", de("198.51.100.7", { method: "POST", headers: { authorization: `Bearer ${t}` } }))).json<{ code: string }>();
    const res = await SELF.fetch(`https://x/parties/room/${code}?token=${t}`, de("198.51.100.7", { headers: { upgrade: "websocket" } }));
    const ws = res.webSocket!;
    ws.accept();
    const erros: string[] = [];
    ws.addEventListener("message", (e) => { const m = JSON.parse(e.data as string); if (m.t === "error") erros.push(m.error); });
    for (let i = 0; i <= FLOOD_MAX; i++) ws.send(JSON.stringify({ t: "chat", text: `oi ${i}` }));
    await sleep(200);
    expect(erros.filter((e) => e === "muitas_mensagens")).toHaveLength(1);
    ws.close();
  });
});
