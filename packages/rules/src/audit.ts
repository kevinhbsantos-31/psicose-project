/**
 * Registros de arbitragem (D-59, aprovado em 16/11/2026): toda decisão de infecção vira um registro imutável.
 * Puro: o servidor compara o estado antes e depois de cada mudança e grava o que mudou.
 */
import type { Attempt, ChatMessage, MonsterId, RoomState } from "./room";
import { confirms, type SemanticResult } from "./semantic";

/** Sobe a cada mudança de regra que altere decisões. Fica gravado em cada registro. */
export const RULES_VERSION = "beta-2026-11-16";
export const MAX_CONTEST_REASON = 500;

/** Mensagem como aparece no registro: só codinomes, nunca ids de conta. */
export type AuditMessage = Pick<ChatMessage, "seq" | "at" | "from" | "to" | "text">;

export interface DecisionRecord {
  match_id: string;
  /** Única por partida: `<tentativa>:<evento>` (gravação idempotente). */
  event_key: string;
  room_code: string;
  occurred_at: string;
  attempt_id: number;
  monster_rule: MonsterId;
  /** "classificacao": uma mensagem analisada pelo veto local ou pela IA (pode ou não confirmar). */
  event: "abertura" | "sucesso" | "falha" | "anulada" | "classificacao";
  monster_codename: string;
  target_codename: string;
  monster_user_id: string;
  target_user_id: string;
  /** Mensagem que provocou a decisão (null quando foi o prazo ou uma saída). */
  trigger_message: AuditMessage | null;
  /** Só o necessário para entender a decisão: a isca e detalhes da regra. */
  context: { bait: AuditMessage | null; word: string | null; count: number };
  /** Silencioso, Eco e Anfitrião decidem por regra fixa; os Monstros de mensagem por veto local, IA ou fallback. */
  layer: "regra" | "veto_local" | "ia" | "fallback";
  classification: string | null;
  confidence: number | null;
  reason: string | null;
  model: string | null;
  /** abertura = null; sucesso = permitir; falha/anulada = bloquear. */
  decision: "permitir" | "bloquear" | null;
  rules_version: string;
}

/** Dados da IA para a decisão (preenchidos pelos Monstros de mensagem). */
export interface SemanticAudit {
  layer: DecisionRecord["layer"];
  classification: string | null;
  confidence: number | null;
  reason: string | null;
  model: string | null;
}

const toAudit = (m: ChatMessage): AuditMessage => ({ seq: m.seq, at: m.at, from: m.from, to: m.to, text: m.text });

/**
 * Registros das tentativas que abriram ou terminaram entre `before` e `after`.
 * `trigger`: a mensagem que estava sendo avaliada, se houver.
 */
export function decisionRecords(
  before: RoomState | null, after: RoomState, messages: readonly ChatMessage[], now: number,
  trigger: ChatMessage | null = null, semantic: SemanticAudit | null = null,
): DecisionRecord[] {
  if (!after.matchId) return [];
  const prev = new Map((before?.attempts ?? []).map((a) => [a.id, a.status]));
  const monster = after.players.find((p) => p.role === "monstro");
  const out: DecisionRecord[] = [];
  for (const a of after.attempts) {
    const was = prev.get(a.id);
    const event = was === undefined ? "abertura" : was === "ativa" && a.status !== "ativa" ? a.status : null;
    if (!event) continue;
    out.push(record(after, a, event, monster?.codename ?? "", monster?.userId ?? "", messages, now, event === "abertura" ? null : trigger, semantic));
  }
  return out;
}

function record(
  s: RoomState, a: Attempt, event: DecisionRecord["event"], monsterCodename: string, monsterUserId: string,
  messages: readonly ChatMessage[], now: number, trigger: ChatMessage | null, semantic: SemanticAudit | null,
): DecisionRecord {
  const bait = a.baitSeq === null ? undefined : messages.find((m) => m.seq === a.baitSeq);
  // Ao fim do prazo o instante da decisão é o fim da janela, não a hora em que o alarm rodou.
  const at = event !== "abertura" && !trigger && a.endsAt !== null && a.endsAt <= now ? a.endsAt : now;
  return {
    match_id: s.matchId!,
    event_key: `${a.id}:${event}`,
    room_code: s.code,
    occurred_at: new Date(event === "abertura" ? a.openedAt : at).toISOString(),
    attempt_id: a.id,
    monster_rule: a.rule,
    event,
    monster_codename: monsterCodename,
    target_codename: a.target,
    monster_user_id: monsterUserId,
    target_user_id: s.players.find((p) => p.codename === a.target)?.userId ?? "",
    trigger_message: trigger ? toAudit(trigger) : null,
    context: { bait: bait ? toAudit(bait) : null, word: a.word, count: a.count },
    layer: semantic?.layer ?? "regra",
    classification: semantic?.classification ?? null,
    confidence: semantic?.confidence ?? null,
    reason: semantic?.reason ?? null,
    model: semantic?.model ?? null,
    decision: event === "abertura" ? null : event === "sucesso" ? "permitir" : "bloquear",
    rules_version: RULES_VERSION,
  };
}

/** Converte o resultado do classificador para o registro. */
export function semanticAudit(r: SemanticResult): SemanticAudit {
  return {
    layer: r.source === "local" ? "veto_local" : r.source,
    classification: r.relation ?? (r.flags.length ? r.flags.join(",") : r.intent ? "intencao" : "sem_intencao"),
    confidence: r.score,
    reason: r.reason.slice(0, 300),
    model: r.source === "ia" ? (r.model ?? null) : null,
  };
}

/** Registro de uma mensagem analisada (cada uma conta, mesmo quando não confirma). */
export function classificationRecord(
  s: RoomState, a: Attempt, msg: ChatMessage, messages: readonly ChatMessage[], r: SemanticResult, now: number,
): DecisionRecord | null {
  if (!s.matchId) return null;
  const monster = s.players.find((p) => p.role === "monstro");
  const rec = record(s, a, "classificacao", monster?.codename ?? "", monster?.userId ?? "", messages, now, msg, semanticAudit(r));
  return { ...rec, event_key: `${a.id}:msg:${msg.seq}`, occurred_at: new Date(msg.at).toISOString(), decision: confirms(r) ? "permitir" : "bloquear" };
}

export interface ArbitrationRequest {
  id: string;
  match_id: string;
  attempt_id: number;
  requester_user_id: string;
  requester_codename: string;
  reason: string;
  requested_at: string;
}

export type ContestError = "arbitragem_indisponivel" | "decisao_invalida" | "motivo_invalido" | "ja_contestada";

/**
 * Pedido de arbitragem: só depois do fim da partida, só por quem jogou, só sobre uma decisão já tomada.
 * Não muda o estado nem o resultado da partida (o pedido é só registrado).
 */
export function contestDecision(
  s: RoomState, userId: string, attemptId: unknown, reason: unknown, already: ReadonlySet<string>, id: string, now: number,
): { ok: true; request: ArbitrationRequest } | { ok: false; error: ContestError } {
  const me = s.players.find((p) => p.userId === userId);
  if (s.phase !== "encerrada" || !me || !s.matchId) return { ok: false, error: "arbitragem_indisponivel" };
  const a = s.attempts.find((x) => x.id === attemptId);
  if (!a || a.status === "ativa") return { ok: false, error: "decisao_invalida" };
  const text = typeof reason === "string" ? reason.trim() : "";
  if (!text || text.length > MAX_CONTEST_REASON) return { ok: false, error: "motivo_invalido" };
  if (already.has(contestKey(userId, a.id))) return { ok: false, error: "ja_contestada" };
  return {
    ok: true,
    request: {
      id, match_id: s.matchId, attempt_id: a.id, requester_user_id: userId, requester_codename: me.codename,
      reason: text, requested_at: new Date(now).toISOString(),
    },
  };
}

export const contestKey = (userId: string, attemptId: number) => `${userId}:${attemptId}`;
