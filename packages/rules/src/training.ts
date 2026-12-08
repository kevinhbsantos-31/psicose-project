/**
 * Modo Treinamentos: uma partida inteira no aparelho, você (Monstro) contra 3 bots Inocentes.
 * Usa as MESMAS funções de regra do servidor (apps/server/src/room.ts), na mesma ordem.
 * Isolado do multiplayer: não abre conexão, não grava no Supabase, não gera registro de arbitragem, ranking, XP ou estatística.
 * Revisão semântica: só a camada local (vetos + léxico), a mesma que o servidor usa quando a IA está fora (opção C).
 */
import { BOT_PROFILES, botStep, createMind, type BotMind, type Difficulty } from "./bots";
import {
  afterMessage, cancelInfect, chooseMonster, EVENT_TEXT, gunAction, infect, leave, pendingEvents,
  resolveClassification, selfInfect, semanticCandidates, tick,
} from "./match";
import type { ClientMessage } from "./protocol";
import { shuffle, type Rng } from "./random";
import {
  createRoom, fail, IMPLEMENTED_MONSTERS, join, LOOKS, ok, postPrivate, postPublic, setPreference, setVisual, startMatch, systemMessage, viewFor,
  type ChatMessage, type MonsterPreference, type Result, type RoomState, type RuleError, type Snapshot,
} from "./room";
import { confirms, fallbackClassify } from "./semantic";

export const TRAINING_CODE = "TREINO";
export const TRAINING_BOTS = ["treino-bot-1", "treino-bot-2", "treino-bot-3"] as const;

export interface Training {
  me: string;
  difficulty: Difficulty;
  state: RoomState;
  messages: ChatMessage[];
  minds: Record<string, BotMind>;
  /** Ações dos bots já decididas, esperando o tempo de "digitação". */
  queue: { at: number; userId: string; msg: ClientMessage }[];
}

/** Começa direto na partida. Você é sempre o Monstro; a preferência salva define qual (ou você escolhe na partida, D-52). */
export function createTraining(me: string, difficulty: Difficulty, rng: Rng, now: number, pref: MonsterPreference | null = null): Result<Training> {
  let s = createRoom(TRAINING_CODE, me, now);
  for (const b of TRAINING_BOTS) {
    const r = join(s, b);
    if (!r.ok) return fail(r.error);
    s = r.value.state;
  }
  const looks = shuffle(LOOKS, rng); // só visual
  s.seats.forEach((u, i) => (s = setVisual(s, u, { look: looks[i]!, skin: null })));
  const started = startMatch(s, rng, now, null);
  if (!started.ok) return fail(started.error);
  const players = started.value.players.map((p) => ({ ...p, role: p.userId === me ? ("monstro" as const) : ("inocente" as const) }));
  let state: RoomState = { ...started.value, players, monsterType: null };
  if (pref) {
    const p = setPreference({ ...s, prefs: {} }, me, pref); // valida a preferência com a regra oficial
    if (p.ok) state = { ...state, monsterType: pref === "aleatorio" ? IMPLEMENTED_MONSTERS[rng(IMPLEMENTED_MONSTERS.length)]! : pref };
  }
  const profile = BOT_PROFILES[difficulty];
  const minds = Object.fromEntries(TRAINING_BOTS.map((b) => [b, createMind(profile, now, rng)]));
  return ok({ me, difficulty, state, messages: [], minds, queue: [] });
}

const everyone = (t: Training) => new Set(t.state.seats);

/** Fotografias dos acontecimentos (D-75), como o commit do servidor. */
function settle(t: Training, now: number) {
  const ev = pendingEvents(t.state, now);
  t.state = ev.state;
  for (const e of ev.events) {
    const posted = systemMessage(t.state, EVENT_TEXT[e.kind](e.alvo), now, e);
    t.state = posted.state;
    t.messages.push(posted.message);
  }
}

/** Mensagem → motor de infecção → revisão semântica (camada local). */
function deliver(t: Training, r: Result<{ state: RoomState; message: ChatMessage }>, now: number): RuleError | null {
  if (!r.ok) return r.error;
  const { state, message } = r.value;
  t.messages.push(message);
  let next = afterMessage(state, message, now);
  for (const c of semanticCandidates(next, message)) {
    const bait = t.messages.find((m) => m.seq === c.attempt.baitSeq)?.text ?? "";
    next = resolveClassification(next, c.attempt.id, confirms(fallbackClassify({ bait, message: message.text, intent: c.intent })), now);
  }
  t.state = next;
  return null;
}

/** Uma intenção (sua ou de um bot), validada pelas regras oficiais. Devolve o erro, se houver. */
export function trainingAct(t: Training, userId: string, m: ClientMessage, now: number): RuleError | null {
  let error: RuleError | null = null;
  const apply = (r: Result<RoomState>) => (r.ok ? ((t.state = r.value), null) : r.error);
  switch (m.t) {
    case "leave":
      t.state = leave(t.state, userId);
      break;
    case "chat":
      error = deliver(t, postPublic(t.state, userId, m.text, now), now);
      break;
    case "pm":
      error = deliver(t, postPrivate(t.state, userId, m.to, m.text, now), now);
      break;
    case "gun": {
      const r = gunAction(t.state, userId, m.action, m.target, now);
      if (!r.ok) error = r.error;
      else {
        const posted = systemMessage(r.value.state, r.value.notice, now);
        t.state = posted.state;
        t.messages.push(posted.message);
      }
      break;
    }
    case "monster":
      error = apply(chooseMonster(t.state, userId, m.id));
      break;
    case "infect":
      error = apply(infect(t.state, userId, m, t.messages, now));
      break;
    case "infect_cancel":
      error = apply(cancelInfect(t.state, userId, m.id));
      break;
    case "self_infect":
      error = apply(selfInfect(t.state, userId, now));
      break;
    default:
      error = "acao_invalida"; // preferência e contestação não existem no treino
  }
  settle(t, now);
  return error;
}

/** Passo do relógio (1 s): prazos, ações dos bots que venceram a espera e novo raciocínio de cada bot. */
export function trainingStep(t: Training, now: number, rng: Rng) {
  t.state = tick(t.state, now);
  settle(t, now);
  const due = t.queue.filter((q) => q.at <= now).sort((a, b) => a.at - b.at);
  t.queue = t.queue.filter((q) => q.at > now);
  for (const q of due) trainingAct(t, q.userId, q.msg, now); // erro = o bot "clicou tarde", como um humano
  const profile = BOT_PROFILES[t.difficulty];
  for (const b of TRAINING_BOTS) {
    const actions = botStep(t.minds[b]!, viewFor(t.state, b, t.messages, everyone(t), now), profile, now, rng);
    t.queue.push(...actions.map((a) => ({ ...a, userId: b })));
  }
}

/** O que você vê: o mesmo Snapshot do servidor. */
export function trainingView(t: Training, now: number): Snapshot {
  return viewFor(t.state, t.me, t.messages, everyone(t), now);
}
