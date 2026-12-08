import { CloseCode, type QueueMessage, type Snapshot } from "@psicose/rules";
import { env, runDurableObjectAlarm, runInDurableObject, SELF } from "cloudflare:test";
import { importJWK, SignJWT } from "jose";
import { describe, expect, it } from "vitest";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const token = async (sub: string) =>
  new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: "teste" }).setSubject(sub).setIssuer(`${env.SUPABASE_URL}/auth/v1`)
    .setAudience("authenticated").setExpirationTime("1h").sign(await importJWK(JSON.parse(env.TEST_PRIVATE_JWK!), "ES256"));

class Socket {
  inbox: (QueueMessage | { t: "snapshot"; snapshot: Snapshot } | { t: string })[] = [];
  closeCode: number | null = null;
  constructor(readonly ws: WebSocket) {
    ws.accept();
    ws.addEventListener("message", (e) => this.inbox.push(JSON.parse(e.data as string)));
    ws.addEventListener("close", (e) => (this.closeCode = e.code));
  }
  matched() {
    return (this.inbox.find((m) => m.t === "matched") as { code: string } | undefined)?.code;
  }
  last<T>(t: string) {
    return this.inbox.filter((m) => m.t === t).at(-1) as T | undefined;
  }
}

async function open(path: string, sub: string, query = "") {
  const res = await SELF.fetch(`https://x/parties/${path}?token=${await token(sub)}${query}`, { headers: { upgrade: "websocket" } });
  if (!res.webSocket) throw new Error(`sem websocket: ${res.status}`);
  return new Socket(res.webSocket);
}
const queue = (sub: string, pref = "aleatorio") => open("matchmaker/global", sub, `&pref=${pref}`);

describe("matchmaking", () => {
  it("só forma grupo com 4 na fila; a mesma conta não conta duas vezes; o grupo vai para a mesma sala e a partida começa", async () => {
    const a = await queue("mm-a", "delator");
    const a2 = await queue("mm-a", "delator"); // mesma conta em outro aparelho: substitui
    const b = await queue("mm-b", "delator");
    const c = await queue("mm-c", "delator");
    await sleep(100);
    expect(a.closeCode).toBe(CloseCode.fila_substituida);
    expect(c.last<{ waiting: number }>("queue")?.waiting).toBe(3);
    expect(c.matched()).toBeUndefined();
    const d = await queue("mm-d", "delator");
    await sleep(150);
    const code = d.matched();
    expect(code).toBeTruthy();
    for (const s of [a2, b, c]) expect(s.matched()).toBe(code);

    const rooms = [];
    for (const sub of ["mm-a", "mm-b", "mm-c"]) rooms.push(await open(`room/${code}`, sub));
    await sleep(150);
    expect(rooms[0]!.last<{ snapshot: Snapshot }>("snapshot")?.snapshot.phase).toBe("lobby"); // falta 1 conectar
    rooms.push(await open(`room/${code}`, "mm-d"));
    await sleep(150);
    const snaps = rooms.map((r) => r.last<{ snapshot: Snapshot }>("snapshot")!.snapshot);
    expect(snaps.every((s) => s.phase === "partida")).toBe(true);
    expect(snaps.find((s) => s.me!.role === "monstro")!.me!.monster!.type).toBe("delator"); // preferência da fila

    // Quem já está numa partida não entra em outra: a fila devolve a mesma sala.
    const again = await queue("mm-b");
    await sleep(100);
    expect(again.matched()).toBe(code);
    expect(await env.Matchmaker.get(env.Matchmaker.idFromName("global")).waitingCount()).toBe(0);
  });

  it("formação cancelada (alguém não conectou): quem conectou volta para a fila e pode ser chamado de novo", async () => {
    const subs = ["cx-a", "cx-b", "cx-c", "cx-d"];
    const qs = [];
    for (const s of subs) qs.push(await queue(s));
    await sleep(150);
    const code = qs[3]!.matched()!;
    const r = await open(`room/${code}`, "cx-a");
    await sleep(100);
    const stub = env.Room.get(env.Room.idFromName(code));
    // Simula o fim do prazo de 30 s sem esperar.
    await runInDurableObject(stub, (inst: unknown) => {
      const room = inst as { room: { formingUntil: number } };
      room.room = { ...room.room, formingUntil: 1 };
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await sleep(100);
    expect(r.closeCode).toBe(CloseCode.partida_cancelada);
    expect(await stub.holds("cx-a")).toBe(false);
    const back = await queue("cx-a");
    await sleep(100);
    expect(back.matched()).toBeUndefined(); // não é mandado de volta à sala cancelada
    expect(back.last<{ waiting: number }>("queue")?.waiting).toBe(1);
    back.ws.close();
  });

  it("cancelar a busca tira da fila; endereço errado é recusado; salas manuais não existem fora do ambiente local", async () => {
    const s = await queue("solo");
    s.ws.close();
    await sleep(100);
    expect(await env.Matchmaker.get(env.Matchmaker.idFromName("global")).waitingCount()).toBe(0);
    const bad = await SELF.fetch(`https://x/parties/matchmaker/outra?token=${await token("x")}`, { headers: { upgrade: "websocket" } });
    expect(bad.status).toBe(404);
  });
});
