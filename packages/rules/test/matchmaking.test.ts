import { describe, expect, it } from "vitest";
import { createMatchRoom, FORMATION_TIMEOUT_MS, holdsPlayer, join, leave, nextWake, secureRandomInt, startMatch, tick } from "../src/index";

const ids = ["u1", "u2", "u3", "u4"];

describe("sala do matchmaking", () => {
  it("nasce com as 4 vagas reservadas e as preferências secretas; ninguém de fora entra", () => {
    const s = createMatchRoom("ABC234", ids, { u2: "eco" }, 0);
    expect(s.seats).toEqual(ids);
    expect(join(s, "u3")).toEqual({ ok: true, value: { state: s, rejoined: true } });
    expect(join(s, "intruso")).toEqual({ ok: false, error: "sala_cheia" });
    expect(holdsPlayer(s, "u1")).toBe(true);
  });

  it("se os 4 não conectarem a tempo, a formação é cancelada e libera todos", () => {
    const s = createMatchRoom("ABC234", ids, {}, 0);
    expect(nextWake(s, 0)).toBe(FORMATION_TIMEOUT_MS);
    expect(tick(s, FORMATION_TIMEOUT_MS - 1)).toBe(s);
    const c = tick(s, FORMATION_TIMEOUT_MS);
    expect(c).toMatchObject({ phase: "encerrada", cancelled: true });
    expect(holdsPlayer(c, "u1")).toBe(false);
  });

  it("sair antes do início cancela para todos; depois do início, a partida segue as regras normais", () => {
    expect(leave(createMatchRoom("ABC234", ids, {}, 0), "u2")).toMatchObject({ cancelled: true });
    const started = startMatch(createMatchRoom("ABC234", ids, {}, 0), secureRandomInt, 1, "m");
    if (!started.ok) throw new Error(started.error);
    expect(tick(started.value, FORMATION_TIMEOUT_MS * 2).phase).toBe("partida");
    expect(holdsPlayer(started.value, "u1")).toBe(true);
    const gone = leave(started.value, "u1");
    expect(holdsPlayer(gone, "u1")).toBe(false); // abandonou: pode voltar para a fila
  });
});
