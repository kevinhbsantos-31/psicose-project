import type { Attempt, ChatMessage, Look, MatchResult, MonsterId, Phase, RoomState } from "./room";

/** D-72: o espectador vê tudo com 3 min de atraso, para ninguém repassar informação útil a quem está jogando. */
export const SPECTATOR_DELAY_MS = 3 * 60_000;

/** Visão do espectador (D-72): revela o Monstro, chat público, PVs e tentativas, sempre como estavam há 3 min. */
export interface SpectatorSnapshot {
  code: string;
  /** "encerrada" só aparece 3 min depois do fim real. */
  phase: Phase;
  delayMs: number;
  /** Instante (relógio do servidor) que o espectador está vendo. */
  asOf: number;
  monster: { codename: string; type: MonsterId | null } | null;
  /** `alive` é em tempo real (mortes são públicas na hora); `infected` respeita o atraso. */
  players: { codename: string; alive: boolean; abandoned: boolean; infected: boolean; look: Look | null; skin: string | null }[];
  attempts: { id: number; rule: MonsterId; target: string; baitSeq: number | null; word: string | null; openedAt: number; status: Attempt["status"] }[];
  messages: ChatMessage[];
  result: MatchResult | null;
}

// shortcut: a hora exata em que uma tentativa foi decidida não é guardada; usa endsAt (prazo) como aproximação.
const decidedAt = (a: Attempt) => a.endsAt ?? a.openedAt;

/** `endedAt`: quando a partida terminou (guardado pela sala), ou null. */
export function spectatorView(state: RoomState, messages: readonly ChatMessage[], endedAt: number | null, now: number): SpectatorSnapshot {
  const asOf = now - SPECTATOR_DELAY_MS;
  const ended = endedAt !== null && endedAt <= asOf;
  const monster = state.players.find((p) => p.role === "monstro");
  return {
    code: state.code,
    phase: state.phase === "encerrada" && !ended ? "partida" : state.phase,
    delayMs: SPECTATOR_DELAY_MS,
    asOf,
    monster: monster ? { codename: monster.codename, type: state.monsterType } : null,
    players: state.players.map((p) => ({
      codename: p.codename, alive: p.alive, abandoned: p.abandoned, infected: p.infectedAt !== null && p.infectedAt <= asOf,
      look: p.look ?? null, skin: p.skin ?? null,
    })),
    attempts: state.attempts
      .filter((a) => a.openedAt <= asOf)
      .map((a) => ({
        id: a.id, rule: a.rule, target: a.target, baitSeq: a.baitSeq, word: a.word, openedAt: a.openedAt,
        status: a.status !== "ativa" && decidedAt(a) <= asOf ? a.status : "ativa",
      })),
    messages: messages.filter((m) => m.at <= asOf),
    result: ended ? state.result : null,
  };
}

/** Próximo instante em que a visão atrasada muda (para a sala acordar e reenviar). null = nada pendente. */
export function nextSpectatorWake(state: RoomState, messages: readonly ChatMessage[], endedAt: number | null, now: number): number | null {
  const times = [
    ...messages.map((m) => m.at),
    ...state.attempts.flatMap((a) => [a.openedAt, decidedAt(a)]),
    ...state.players.flatMap((p) => (p.infectedAt === null ? [] : [p.infectedAt])),
    ...(endedAt === null ? [] : [endedAt]),
  ].map((t) => t + SPECTATOR_DELAY_MS).filter((t) => t > now);
  return times.length ? Math.min(...times) : null;
}
