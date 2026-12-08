import { describe, expect, it } from "vitest";
import {
  CODENAMES_F, CODENAMES_M, createRoom, DEATH_AFTER_MS, EVENT_TEXT, gunAction, join, NOTIFY_DELAY_MS, parseVisual, pendingEvents, pickCodenames,
  postPublic, secureRandomInt, setVisual, startMatch, tick, viewFor, type Result, type RoomState,
} from "../src/index";

// D-75: imagens de evento no chat público, codinomes por aparência, aparência vinda do inventário e "devorado".
const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const LOOKS = { u0: "f1", u1: "m2", u2: "f3", u3: "m4" } as const;

function setup() {
  let s = createRoom("ABC234", "u0", 0);
  for (const u of ["u1", "u2", "u3"]) s = must(join(s, u)).state;
  for (const [u, look] of Object.entries(LOOKS)) s = setVisual(s, u, { look, skin: u === "u0" ? "noiva" : null });
  s = must(startMatch(s, secureRandomInt, 0));
  const M = s.players.find((p) => p.role === "monstro")!;
  const inn = s.players.filter((p) => p.role === "inocente");
  return { s, M, A: inn[0]!, B: inn[1]!, C: inn[2]! };
}
const infectAt = (s: RoomState, codename: string, at: number): RoomState => ({
  ...s, players: s.players.map((p) => (p.codename === codename ? { ...p, infectedAt: at, notifyAt: at + NOTIFY_DELAY_MS } : p)),
});
const armed = (s: RoomState, holder: string): RoomState => ({ ...s, gun: { ...s.gun, holder, armed: true } });

describe("eventos do chat (D-75)", () => {
  it("codinome segue a aparência e a aparência/skin vão para o snapshot de todos", () => {
    const { s } = setup();
    for (const p of s.players) {
      expect((p.look!.startsWith("f") ? CODENAMES_F : CODENAMES_M) as readonly string[]).toContain(p.codename);
      expect(p.look).toBe(LOOKS[p.userId as keyof typeof LOOKS]);
    }
    const view = viewFor(s, "u1", [], new Set(), 0);
    expect(view.players.find((p) => p.look === "f1")?.skin).toBe("noiva");
    expect(JSON.stringify(view)).not.toContain("u0"); // nunca ids de conta
    // Sem aparência: qualquer codinome que sobrou, sem repetir.
    expect(new Set(pickCodenames(["m1", null, null, "m3"], secureRandomInt)).size).toBe(4);
  });

  it("aparência só no lobby e só do formato do banco", () => {
    const { s } = setup();
    expect(setVisual(s, "u1", { look: "m1", skin: null })).toBe(s); // partida já começou
    expect(parseVisual({ aparencia: "x9", skin_equipada: null })).toBeNull();
    expect(parseVisual({ aparencia: "m3", skin_equipada: "<script>" })).toEqual({ look: "m3", skin: null });
  });

  it("infectado: foto quando a infecção fica pública (2 min), uma vez só; mensagens seguintes levam o status", () => {
    let { s, A } = setup();
    s = infectAt(s, A.codename, 1000);
    expect(pendingEvents(s, 1000 + NOTIFY_DELAY_MS - 1).events).toEqual([]);
    const r = pendingEvents(s, 1000 + NOTIFY_DELAY_MS);
    expect(r.events).toEqual([{ kind: "infectado", alvo: A.codename }]);
    expect(pendingEvents(r.state, 1000 + NOTIFY_DELAY_MS + 5).events).toEqual([]); // idempotente
    expect(must(postPublic(r.state, A.userId, "oi", 900)).message.infected).toBeUndefined();
    expect(must(postPublic(r.state, A.userId, "estranho...", 1000 + NOTIFY_DELAY_MS)).message.infected).toBe(true);
    expect(viewFor(r.state, "u1", [], new Set(), 10 ** 7).players.find((p) => p.codename === A.codename)?.infected).toBe(true); // continua público
  });

  it("devorado: o infectado morre no prazo atual (1º em 5 min) e a morte é publicada como devorado", () => {
    let { s, A } = setup();
    s = infectAt(s, A.codename, 0);
    s = pendingEvents(s, NOTIFY_DELAY_MS).state; // foto da infecção aos 2 min
    s = tick(s, DEATH_AFTER_MS);
    expect(s.players.find((p) => p.codename === A.codename)).toMatchObject({ alive: false, cause: "infeccao" });
    expect(pendingEvents(s, DEATH_AFTER_MS).events).toEqual([{ kind: "devorado", alvo: A.codename }]);
    expect(EVENT_TEXT.devorado("Morgana")).toBe("Morgana foi devorada.");
  });

  it("baleado: tiro em inocente gera a foto com atirador e vítima", () => {
    let { s, A, B } = setup();
    s = must(gunAction(armed(s, A.codename), A.userId, "disparar", B.codename, 5)).state;
    expect(pendingEvents(s, 5).events).toEqual([{ kind: "baleado", alvo: B.codename, atirador: A.codename }]);
    expect(EVENT_TEXT.baleado(B.codename)).toBe("O monstro convenceu vocês a matarem um pobre inocente.");
  });

  it("monstro morto: foto final com atirador e sobreviventes; vitória do Monstro mostra o tipo e os mortos", () => {
    let { s, M, A, B, C } = setup();
    s = { ...s, monsterType: "eco" };
    const won = must(gunAction(armed(s, A.codename), A.userId, "disparar", M.codename, 5)).state;
    expect(pendingEvents(won, 5).events).toEqual([
      { kind: "monstro_morto", alvo: M.codename, atirador: A.codename, tipo: "eco", outros: [A, B, C].map((p) => p.codename) },
    ]);
    // Dois inocentes mortos a tiro → último inocente → vitória do Monstro.
    let lost = must(gunAction(armed(s, A.codename), A.userId, "disparar", B.codename, 5)).state;
    lost = must(gunAction(armed(lost, A.codename), A.userId, "disparar", C.codename, 6)).state;
    const fim = pendingEvents(lost, 6).events.at(-1);
    expect(fim).toMatchObject({ kind: "vitoria_monstro", alvo: M.codename, tipo: "eco" });
    expect(fim?.outros?.sort()).toEqual([B.codename, C.codename].sort());
  });

  it("abandono não gera foto", () => {
    const { s, A } = setup();
    const gone = { ...s, players: s.players.map((p) => (p.codename === A.codename ? { ...p, alive: false, abandoned: true, cause: "abandono" as const } : p)) };
    expect(pendingEvents(gone, 1).events).toEqual([]);
  });
});
