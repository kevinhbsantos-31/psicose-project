import { describe, expect, it } from "vitest";
import {
  afterMessage, chooseMonster, contestDecision, contestKey, createRoom, decisionRecords, infect, join, leave, postPublic,
  RULES_VERSION, secureRandomInt, startMatch, tick, viewFor, type ChatMessage, type Result, type RoomState,
} from "../src/index";

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

/** Partida com Silencioso: isca pública do Monstro, alvo A. */
function setup() {
  let s = createRoom("ABC234", "u0", 0);
  for (const u of ["u1", "u2", "u3"]) s = must(join(s, u)).state;
  s = must(startMatch(s, secureRandomInt, 0, "partida-1"));
  const M = s.players.find((p) => p.role === "monstro")!;
  const [A] = s.players.filter((p) => p.role === "inocente");
  s = must(chooseMonster(s, M.userId, "silencioso"));
  const posted = must(postPublic(s, M.userId, "Alguém ouviu isso?", 1000));
  const msgs: ChatMessage[] = [posted.message];
  return { s: posted.state, M, A: A!, msgs };
}

describe("registros de decisão (arbitragem)", () => {
  it("startMatch grava o id da partida; o snapshot mostra o número e nada antes do fim", () => {
    const { s, A } = setup();
    expect(s.matchId).toBe("partida-1");
    const v = viewFor(s, A.userId, [], new Set());
    expect(v.matchId).toBe("partida-1");
    expect(v.decisions).toEqual([]);
  });

  it("abertura e sucesso pelo prazo: um registro cada, com isca, regra, ids e versão das regras", () => {
    const { s, M, A, msgs } = setup();
    const opened = must(infect(s, M.userId, { target: A.codename, bait: msgs[0]!.seq }, msgs, 2000));
    const [open] = decisionRecords(s, opened, msgs, 2000);
    expect(open).toMatchObject({
      match_id: "partida-1", event_key: "1:abertura", event: "abertura", decision: null, layer: "regra",
      monster_rule: "silencioso", monster_user_id: M.userId, target_user_id: A.userId, target_codename: A.codename,
      rules_version: RULES_VERSION, trigger_message: null,
    });
    expect(open!.context.bait?.text).toBe("Alguém ouviu isso?");
    expect(decisionRecords(opened, opened, msgs, 2000)).toEqual([]); // nada mudou → nada gravado

    const done = tick(opened, 2000 + 80_000 + 5000);
    const [ok] = decisionRecords(opened, done, msgs, 2000 + 85_000);
    expect(ok).toMatchObject({ event_key: "1:sucesso", decision: "permitir" });
    expect(ok!.occurred_at).toBe(new Date(82_000).toISOString()); // fim da janela, não a hora do alarm
  });

  it("falha provocada por mensagem guarda a mensagem; saída do alvo vira anulada", () => {
    const { s, M, A, msgs } = setup();
    const opened = must(infect(s, M.userId, { target: A.codename, bait: msgs[0]!.seq }, msgs, 2000));
    const p = must(postPublic(opened, A.userId, "oi", 3000));
    const after = afterMessage(p.state, p.message, 3000);
    const [rec] = decisionRecords(opened, after, [...msgs, p.message], 3000, p.message);
    expect(rec).toMatchObject({ event: "falha", decision: "bloquear", trigger_message: { text: "oi", from: A.codename } });

    const opened2 = must(infect({ ...after, cooldownUntil: 0 }, M.userId, { target: A.codename, bait: msgs[0]!.seq }, msgs, 4000));
    const gone = leave(opened2, A.userId);
    expect(decisionRecords(opened2, gone, msgs, 5000).map((r) => r.event)).toEqual(["anulada"]);
  });

  it("sem id de partida não grava (lobby)", () => {
    expect(decisionRecords(null, createRoom("ABC234", "u0", 0), [], 0)).toEqual([]);
  });
});

describe("pedido de arbitragem", () => {
  function ended(): { s: RoomState; M: ReturnType<typeof setup>["M"]; A: ReturnType<typeof setup>["A"] } {
    const { s, M, A, msgs } = setup();
    let st = must(infect(s, M.userId, { target: A.codename, bait: msgs[0]!.seq }, msgs, 2000));
    st = tick(st, 90_000);
    return { s: leave(st, M.userId), M, A }; // Monstro abandona → fim
  }

  it("só depois do fim, só quem jogou, só decisão tomada, com motivo", () => {
    const { s, A } = ended();
    expect(s.phase).toBe("encerrada");
    const r = contestDecision(s, A.userId, 1, "  Eu não estava calado  ", new Set(), "req-1", 100_000);
    expect(r).toEqual({
      ok: true,
      request: {
        id: "req-1", match_id: "partida-1", attempt_id: 1, requester_user_id: A.userId, requester_codename: A.codename,
        reason: "Eu não estava calado", requested_at: new Date(100_000).toISOString(),
      },
    });
    expect(contestDecision(s, "intruso", 1, "x", new Set(), "r", 0)).toEqual({ ok: false, error: "arbitragem_indisponivel" });
    expect(contestDecision(s, A.userId, 99, "x", new Set(), "r", 0)).toEqual({ ok: false, error: "decisao_invalida" });
    expect(contestDecision(s, A.userId, 1, "   ", new Set(), "r", 0)).toEqual({ ok: false, error: "motivo_invalido" });
    expect(contestDecision(s, A.userId, 1, "x".repeat(501), new Set(), "r", 0)).toEqual({ ok: false, error: "motivo_invalido" });
    expect(contestDecision(s, A.userId, 1, "x", new Set([contestKey(A.userId, 1)]), "r", 0)).toEqual({ ok: false, error: "ja_contestada" });
  });

  it("durante a partida não há arbitragem e o snapshot final lista as decisões sem dados internos", () => {
    const { s, M, A, msgs } = setup();
    const opened = must(infect(s, M.userId, { target: A.codename, bait: msgs[0]!.seq }, msgs, 2000));
    expect(contestDecision(opened, A.userId, 1, "x", new Set(), "r", 0)).toEqual({ ok: false, error: "arbitragem_indisponivel" });
    const fim = ended();
    expect(viewFor(fim.s, fim.A.userId, [], new Set()).decisions).toEqual([{ id: 1, rule: "silencioso", target: fim.A.codename, status: "sucesso", at: 82_000 }]);
  });
});
