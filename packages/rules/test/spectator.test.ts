import { describe, expect, it } from "vitest";
import {
  createRoom, join, nextSpectatorWake, postPrivate, postPublic, secureRandomInt, SPECTATOR_DELAY_MS, spectatorView, startMatch,
  type ChatMessage, type Result,
} from "../src/index";

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const D = SPECTATOR_DELAY_MS;

describe("espectador (D-72)", () => {
  it("vê Monstro, público e PV, mas só o que tem mais de 3 min; resultado só 3 min depois do fim", () => {
    let s = createRoom("ABC234", "u0", 0);
    for (const u of ["u1", "u2", "u3"]) s = must(join(s, u)).state;
    s = must(startMatch(s, secureRandomInt, 0));
    const [A, B] = s.players;
    const msgs: ChatMessage[] = [];
    let r = must(postPublic(s, A!.userId, "oi", 1000));
    msgs.push(r.message);
    r = must(postPrivate(r.state, A!.userId, B!.codename, "segredo", 2000));
    msgs.push(r.message);
    s = r.state;

    const early = spectatorView(s, msgs, null, 1000 + D - 1);
    expect(early.messages).toEqual([]);
    expect(early.monster?.codename).toBe(s.players.find((p) => p.role === "monstro")!.codename);
    expect(JSON.stringify(early)).not.toContain("u0"); // nunca ids de conta

    expect(spectatorView(s, msgs, null, 2000 + D).messages.map((m) => m.text)).toEqual(["oi", "segredo"]);
    expect(nextSpectatorWake(s, msgs, null, 1000 + D)).toBe(2000 + D);

    const done = { ...s, phase: "encerrada" as const, result: { winner: "monstro" as const, reason: "infeccao" as const, monster: { codename: "x", type: null } } };
    expect(spectatorView(done, msgs, 5000, 5000 + D - 1)).toMatchObject({ phase: "partida", result: null });
    expect(spectatorView(done, msgs, 5000, 5000 + D).result?.winner).toBe("monstro");
  });
});
