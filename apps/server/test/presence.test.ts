import { type StatsMessage } from "@psicose/rules";
import { env, SELF } from "cloudflare:test";
import { importJWK, SignJWT } from "jose";
import { getServerByName } from "partyserver";
import { describe, expect, it } from "vitest";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const token = async (sub: string) =>
  new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: "teste" }).setSubject(sub).setIssuer(`${env.SUPABASE_URL}/auth/v1`)
    .setAudience("authenticated").setExpirationTime("1h").sign(await importJWK(JSON.parse(env.TEST_PRIVATE_JWK!), "ES256"));

async function open(path: string, sub: string, query = "") {
  const res = await SELF.fetch(`https://x/parties/${path}?token=${await token(sub)}${query}`, { headers: { upgrade: "websocket" } });
  const ws = res.webSocket;
  if (!ws) throw new Error(`sem websocket: ${res.status}`);
  ws.accept();
  const inbox: { t: string; [k: string]: unknown }[] = [];
  ws.addEventListener("message", (e) => inbox.push(JSON.parse(e.data as string)));
  return { ws, inbox, last: () => inbox.filter((m) => m.t === "stats").at(-1) as StatsMessage | undefined };
}
const stats = async () => (await SELF.fetch("https://x/stats")).json<{ online: number; playing: number }>();

describe("contador online / jogando", () => {
  it("online conta contas distintas; sem token não conecta; saída atualiza", async () => {
    const a = await open("presence/global", "pr-a");
    const a2 = await open("presence/global", "pr-a"); // mesma conta em dois aparelhos conta 1
    const b = await open("presence/global", "pr-b");
    await sleep(100);
    expect(b.last()).toMatchObject({ online: 2, playing: 0 });
    expect(await stats()).toEqual({ online: 2, playing: 0 });
    b.ws.close();
    await sleep(100);
    expect(a.last()?.online).toBe(1);
    a2.ws.close();
    expect((await SELF.fetch("https://x/parties/presence/global", { headers: { upgrade: "websocket" } })).status).toBe(401);
    expect((await SELF.fetch("https://x/parties/presence/outro?token=x", { headers: { upgrade: "websocket" } })).status).toBe(404);
  });

  it("partida começa → jogando 4; termina → 0", async () => {
    const q = [];
    for (const s of ["pr-1", "pr-2", "pr-3", "pr-4"]) q.push(await open("matchmaker/global", s));
    await sleep(150);
    const code = q[0]!.inbox.find((m) => m.t === "matched")?.code as string;
    expect(code).toBeTruthy();
    const players = [];
    for (const s of ["pr-1", "pr-2", "pr-3", "pr-4"]) players.push(await open(`room/${code}`, s));
    await sleep(200);
    expect((await stats()).playing).toBe(4);

    // D-72: espectador sorteado; nunca a própria partida; vê o Monstro, nada antes de 3 min; não influencia; jogadores são avisados.
    const spectate = async (sub: string) =>
      SELF.fetch("https://x/spectate", { method: "POST", headers: { authorization: `Bearer ${await token(sub)}` } });
    expect((await spectate("pr-1")).status).toBe(404); // só existe a partida dele
    const got = await (await spectate("pr-x")).json<{ code: string }>();
    expect(got.code).toBe(code);
    const watcher = await open(`room/${code}`, "pr-x", "&watch=1");
    await sleep(150);
    const view = watcher.inbox.filter((m) => m.t === "watch").at(-1)?.snapshot as { monster: { codename: string } | null; messages: unknown[] };
    expect(view.monster?.codename).toBeTruthy();
    expect(view.messages).toEqual([]);
    watcher.ws.send(JSON.stringify({ t: "chat", text: "oi" }));
    players[0]!.ws.send(JSON.stringify({ t: "chat", text: "agora" }));
    await sleep(150);
    expect(watcher.inbox.some((m) => m.t === "msg" || m.t === "snapshot")).toBe(false); // nada em tempo real
    const snap = players[1]!.inbox.filter((m) => m.t === "snapshot").at(-1)?.snapshot as { spectators: number };
    expect(snap.spectators).toBe(1);
    const texts = players[1]!.inbox.flatMap((m) => (m.t === "msg" ? [(m.message as { text: string }).text] : []));
    expect(texts).toEqual(["agora"]); // a mensagem do espectador não entrou
    await (await getServerByName(env.Presence, "global")).setMatch(code, 0);
    expect((await stats()).playing).toBe(0);
  });
});
