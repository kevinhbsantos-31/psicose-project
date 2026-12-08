// Capacidade: 10 jogadores entram na fila ao mesmo tempo → 2 partidas independentes + 2 na fila.
import { type QueueMessage, type Snapshot } from "@psicose/rules";
import { env, SELF } from "cloudflare:test";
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
  snap() {
    return (this.inbox.filter((m) => m.t === "snapshot").at(-1) as { snapshot: Snapshot } | undefined)?.snapshot;
  }
  waiting() {
    return (this.inbox.filter((m) => m.t === "queue").at(-1) as { waiting: number } | undefined)?.waiting;
  }
  send(m: unknown) {
    this.ws.send(JSON.stringify(m));
  }
}
async function open(path: string, sub: string, query = "") {
  const res = await SELF.fetch(`https://x/parties/${path}?token=${await token(sub)}${query}`, { headers: { upgrade: "websocket" } });
  if (!res.webSocket) throw new Error(`sem websocket: ${res.status}`);
  return new Socket(res.webSocket);
}
const mm = () => env.Matchmaker.get(env.Matchmaker.idFromName("global"));
const ids = Array.from({ length: 10 }, (_, i) => `cap-${String(i + 1).padStart(2, "0")}`);

describe("capacidade: 10 jogadores simultâneos", () => {
  it("forma 2 partidas isoladas, deixa 2 na fila e os chama quando houver mais 2 jogadores", async () => {
    // Entrada simultânea, com o jogador 1 abrindo a busca duas vezes ao mesmo tempo (outro aparelho).
    const qs = await Promise.all([...ids, ids[0]!].map((id) => open("matchmaker/global", id, "&pref=delator")));
    await sleep(300);
    // O jogador 1 tem 2 buscas (qs[0] e qs[10]); só uma fica válida.
    const matchedOf = (i: number) => qs[i]!.matched() ?? (i === 0 ? qs[10]!.matched() : undefined);
    const byUser = new Map(ids.map((id, i) => [id, matchedOf(i)]));
    const codes = new Map<string, string[]>();
    for (const [id, code] of byUser) if (code) codes.set(code, [...(codes.get(code) ?? []), id]);
    // 1 e 2. Duas salas, cada uma com seu código, 4 jogadores diferentes em cada; ninguém em duas.
    expect(codes.size).toBe(2);
    for (const players of codes.values()) expect(new Set(players).size).toBe(4);
    const waitingIds = ids.filter((id) => !byUser.get(id));
    expect(waitingIds.length).toBe(2);
    expect(await mm().waitingCount()).toBe(2);

    // Os 8 conectam às suas salas ao mesmo tempo; as duas partidas começam.
    const [codeA, codeB] = [...codes.keys()] as [string, string];
    const conn = new Map<string, Socket>();
    await Promise.all([...codes].flatMap(([code, players]) => players.map(async (id) => conn.set(id, await open(`room/${code}`, id)))));
    await sleep(300);
    const roomOf = (code: string) => codes.get(code)!.map((id) => ({ id, s: conn.get(id)! }));
    const A = roomOf(codeA), B = roomOf(codeB);
    for (const p of [...A, ...B]) expect(p.s.snap()?.phase).toBe("partida");
    expect(A[0]!.s.snap()!.matchId).not.toBe(B[0]!.s.snap()!.matchId);
    // Cada sala tem exatamente 1 Monstro.
    for (const R of [A, B]) expect(R.filter((p) => p.s.snap()!.me!.role === "monstro").length).toBe(1);

    // 3 e 4. Chat público e privado da sala A não chegam à sala B.
    A[0]!.s.send({ t: "chat", text: "mensagem secreta da sala A" });
    A[1]!.s.send({ t: "pm", to: A[2]!.s.snap()!.me!.codename, text: "privado da sala A" });
    // 5. Revólver e eliminação na sala A: um Inocente pega, outro autoriza, atira num terceiro Inocente.
    const innA = A.filter((p) => p.s.snap()!.me!.role !== "monstro");
    const bBefore = JSON.stringify(B.map((p) => ({ gun: p.s.snap()!.gun, players: p.s.snap()!.players })));
    innA[0]!.s.send({ t: "gun", action: "pegar" });
    await sleep(100);
    innA[1]!.s.send({ t: "gun", action: "permitir" });
    await sleep(100);
    innA[0]!.s.send({ t: "gun", action: "disparar", target: innA[2]!.s.snap()!.me!.codename });
    await sleep(200);
    const aText = JSON.stringify(A[2]!.s.snap()!.messages);
    expect(aText).toContain("mensagem secreta da sala A");
    expect(A[0]!.s.snap()!.gun!.bullets).toBe(1);
    expect(A[0]!.s.snap()!.players.filter((p) => !p.alive).length).toBe(1);
    for (const p of B) {
      const all = JSON.stringify(p.s.inbox);
      expect(all).not.toContain("mensagem secreta da sala A");
      expect(all).not.toContain("privado da sala A");
    }
    expect(JSON.stringify(B.map((p) => ({ gun: p.s.snap()!.gun, players: p.s.snap()!.players })))).toBe(bBefore);
    expect(B[0]!.s.snap()!.gun!.bullets).toBe(2);

    // Quem está numa partida e abre a fila de novo é devolvido à própria sala (não ocupa outra vaga).
    const again = await open("matchmaker/global", B[0]!.id);
    await sleep(150);
    expect(again.matched()).toBe(codeB);
    expect(await mm().waitingCount()).toBe(2);

    // 6 e 9. Dois Inocentes da sala B saem (abandono definitivo, D-29). Eles e os 2 da fila formam a 3ª partida.
    const leavers = B.filter((p) => p.s.snap()!.me!.role !== "monstro").slice(0, 2);
    for (const p of leavers) p.s.send({ t: "leave" });
    await sleep(200);
    expect(B.find((p) => !leavers.includes(p))!.s.snap()!.players.filter((p) => p.abandoned).length).toBe(2);
    const back = await Promise.all(leavers.map((p) => open("matchmaker/global", p.id)));
    await sleep(300);
    const code3 = back[0]!.matched();
    expect(code3).toBeTruthy();
    expect([codeA, codeB]).not.toContain(code3);
    expect(back[1]!.matched()).toBe(code3);
    for (const id of waitingIds) expect(matchedOf(ids.indexOf(id))).toBe(code3);
    expect(await mm().waitingCount()).toBe(0);
  });
});
