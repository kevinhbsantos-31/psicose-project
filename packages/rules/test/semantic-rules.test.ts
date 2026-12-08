import { describe, expect, it } from "vitest";
import {
  chooseMonster, createRoom, setPreference, IMPLEMENTED_MONSTERS, CODENAME_POOL, holdForClassification, infect, join, nextWake, postPrivate, postPublic, resolveClassification,
  secureRandomInt, semanticCandidates, startMatch, tick, viewFor, type ChatMessage, type MonsterId, type Result,
} from "../src/index";

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

/** Monstro de mensagem com isca (pública ou no PV com a vítima A) e tentativa aberta em t = 2 s. */
function open(type: MonsterId, baitInPv = false) {
  let s = createRoom("ABC234", "u0", 0);
  for (const u of ["u1", "u2", "u3"]) s = must(join(s, u)).state;
  s = must(startMatch(s, secureRandomInt, 0, "p"));
  const M = s.players.find((p) => p.role === "monstro")!;
  const [A, B] = s.players.filter((p) => p.role === "inocente") as [typeof M, typeof M];
  s = must(chooseMonster(s, M.userId, type));
  const b = must(baitInPv ? postPrivate(s, M.userId, A.codename, "isca", 1000) : postPublic(s, M.userId, "isca", 1000));
  const msgs: ChatMessage[] = [b.message];
  s = must(infect(b.state, M.userId, { target: A.codename, bait: b.message.seq }, msgs, 2000));
  return { s, M, A, B, msgs };
}

describe("Monstros de mensagem (Gemma; regras em INFECCAO.md §3)", () => {
  it("janela de 35 s; sem confirmação → falha com recarga", () => {
    const { s } = open("concordante");
    expect(s.attempts[0]).toMatchObject({ endsAt: 37_000, status: "ativa", pending: 0 });
    expect(tick(s, 37_000).attempts[0]!.status).toBe("falha");
  });

  it("isca: própria, no público ou no PV com a vítima; nunca de outro jogador", () => {
    expect(open("delator", true).s.attempts).toHaveLength(1);
    expect(open("socorro", true).s.attempts).toHaveLength(1);
    expect(() => open("concordante", true)).toThrow("isca_invalida"); // PT-17: só público
    expect(() => open("contestador", true)).toThrow("isca_invalida");
    const { s, M, A, B } = open("delator");
    const other = must(postPrivate({ ...s, attempts: [] }, M.userId, B.codename, "x", 3000));
    expect(infect(other.state, M.userId, { target: A.codename, bait: other.message.seq }, [other.message], 3000)).toEqual({ ok: false, error: "isca_invalida" });
  });

  it.each([
    ["concordante", "publico", true], ["concordante", "pv-monstro", false], // Q-04
    ["contestador", "publico", true], ["contestador", "pv-monstro", false],
    ["socorro", "publico", true], ["socorro", "pv-monstro", true], ["socorro", "pv-outro", true], // PT-18
    ["delator", "publico", true], ["delator", "pv-monstro", false],
    ["confidente", "publico", false], ["confidente", "pv-monstro", true], ["confidente", "pv-outro", false],
  ] as const)("%s: evidência em %s → %s", (type, channel, expected) => {
    const { s, M, A, B } = open(type);
    const to = channel === "publico" ? null : channel === "pv-monstro" ? M.codename : B.codename;
    const msg: ChatMessage = { seq: 9, at: 3000, from: A.codename, to, text: "x" };
    expect(semanticCandidates(s, msg).length > 0).toBe(expected);
  });

  it("só mensagens da vítima, dentro da janela", () => {
    const { s, B, A } = open("contestador");
    expect(semanticCandidates(s, { seq: 9, at: 3000, from: B.codename, to: null, text: "x" })).toEqual([]);
    expect(semanticCandidates(s, { seq: 9, at: 1500, from: A.codename, to: null, text: "x" })).toEqual([]);
    expect(semanticCandidates(s, { seq: 9, at: 37_001, from: A.codename, to: null, text: "x" })).toEqual([]);
  });

  it("confirmação infecta; não confirmação mantém a janela", () => {
    const { s, A } = open("socorro");
    const held = holdForClassification(s, [1], 3000 + 10_000);
    expect(resolveClassification(held, 1, false, 4000).attempts[0]).toMatchObject({ status: "ativa", pending: 0, holdUntil: 0 });
    const ok = resolveClassification(held, 1, true, 4000);
    expect(ok.attempts[0]!.status).toBe("sucesso");
    expect(ok.players.find((p) => p.codename === A.codename)!.infectedAt).toBe(4000);
  });

  it("mensagem no último segundo: o prazo espera a IA (até o limite) e a confirmação ainda vale", () => {
    const { s } = open("delator");
    const held = holdForClassification(s, [1], 36_000 + 10_000);
    expect(tick(held, 38_000).attempts[0]!.status).toBe("ativa"); // janela venceu, mas há análise pendente
    expect(nextWake(held, 38_000)).toBe(46_000);
    expect(resolveClassification(held, 1, true, 39_000).attempts[0]!.status).toBe("sucesso");
    expect(tick(held, 46_000).attempts[0]!.status).toBe("falha"); // IA nunca voltou → falha no limite
  });

  it("preferência de Monstro: secreta, só no lobby; o sorteado já começa com ela", () => {
    let s = createRoom("ABC234", "u0", 0);
    for (const u of ["u1", "u2", "u3"]) s = must(join(s, u)).state;
    for (const u of ["u0", "u1", "u2", "u3"]) s = must(setPreference(s, u, "delator"));
    expect(setPreference(s, "u0", "reflexo")).toEqual({ ok: false, error: "monstro_indisponivel" });
    expect(setPreference(s, "intruso", "eco")).toEqual({ ok: false, error: "acao_invalida" });
    const started = must(startMatch(s, secureRandomInt, 0, "p"));
    expect(started.monsterType).toBe("delator");
    expect(setPreference(started, "u0", "eco")).toEqual({ ok: false, error: "acao_invalida" });
    expect(JSON.stringify(viewFor(started, "u0", [], new Set(), 0))).not.toContain("prefs");
    for (const u of ["u0", "u1", "u2", "u3"]) s = must(setPreference(s, u, "aleatorio"));
    expect(IMPLEMENTED_MONSTERS).toContain(must(startMatch(s, secureRandomInt, 0, "p")).monsterType);
    expect(must(startMatch({ ...s, prefs: {} }, secureRandomInt, 0, "p")).monsterType).toBeNull(); // escolhe na partida
  });

  it("codinomes novos, sem repetição", () => {
    const s = open("delator").s;
    const names = s.players.map((p) => p.codename);
    expect(new Set(names).size).toBe(4);
    for (const n of names) expect(CODENAME_POOL).toContain(n);
    expect(CODENAME_POOL).toHaveLength(8); // D-75: 4 masculinos + 4 femininos
  });
});
