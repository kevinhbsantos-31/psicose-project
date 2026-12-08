import {
  afterMessage, audienceOf, EVENT_TEXT, pendingEvents, setVisual, cancelInfect, chooseMonster, classificationRecord, CloseCode, confirms, contestDecision, contestKey,
  createRoom, decisionRecords, gunAction, holdForClassification, hybridClassifier, infect, join, leave, markAway,
  resolveClassification, semanticAudit, setPreference, createMatchRoom, holdsPlayer, type MonsterPreference, semanticCandidates, workersAIClassifier, type AiRunner, type Attempt, type Classifier,
  type DecisionRecord, type Intent, type SemanticAudit,
  markBack, MAX_PLAYERS, nextWake, parseClientMessage, postPrivate, postPublic, secureRandomInt, selfInfect, startMatch,
  systemMessage, tick, viewFor, nextSpectatorWake, spectatorView, SPECTATOR_DELAY_MS, type ChatMessage, type Result, type RoomState, type ServerError, type ServerMessage,
} from "@psicose/rules";
import { getServerByName, Server, type Connection, type ConnectionContext, type WSMessage } from "partyserver";
import { auditEnabled, insertRows, type AuditTable, type OutboxItem } from "./audit";
import { USER_HEADER } from "./auth";
import { fetchVisual, SPECTATOR_HEADER } from "./entitlement";

type ConnState = { userId: string; spectator?: true };
const SPECTATOR_TAG = "espectador";
export const FLOOD_MAX = 30; // mensagens por conexão…
export const FLOOD_JANELA_MS = 10_000; // …a cada 10 s
const ENDED_KEY = "endedAt";
type Conn = Connection<ConnState>;

const STATE_KEY = "state";
const msgKey = (seq: number) => `msg:${String(seq).padStart(8, "0")}`;
/** Fila de registros de arbitragem ainda não confirmados pelo Supabase. */
const OUT_PREFIX = "out:";
const CONTESTED_KEY = "contested";
const AUDIT_RETRY_MS = 60_000;
/** O fim da janela espera a IA no máximo isto (o classificador desiste em 3 s e cai no fallback local). */
const CLASSIFY_HOLD_MS = 10_000;

const REJECT_CODE: Partial<Record<ServerError, number>> = {
  sala_inexistente: CloseCode.sala_inexistente,
  sala_cheia: CloseCode.sala_cheia,
  partida_em_andamento: CloseCode.partida_em_andamento,
  abandonou: CloseCode.abandonou,
};

/**
 * Uma sala = um Durable Object. O estado autoritativo fica no armazenamento SQLite do DO;
 * os campos em memória são só cache, recarregados em onStart (após hibernação, deploy ou queda).
 * Prazos (janelas de infecção, aviso à vítima, abandono por ausência) usam o alarm do DO.
 */
export class Room extends Server<Env> {
  static options = { hibernate: true };

  private room: RoomState | null = null;
  private messages: ChatMessage[] = [];
  private pendingAudit = 0;
  /** D-72: quando a partida terminou (a visão atrasada do espectador mostra o fim 3 min depois). */
  private endedAt: number | null = null;

  async onStart() {
    this.room = (await this.ctx.storage.get<RoomState>(STATE_KEY)) ?? null;
    this.messages = [...(await this.ctx.storage.list<ChatMessage>({ prefix: "msg:" })).values()];
    this.pendingAudit = (await this.ctx.storage.list({ prefix: OUT_PREFIX })).size;
    this.endedAt = (await this.ctx.storage.get<number>(ENDED_KEY)) ?? null;
  }

  /** RPC do Worker. Falso se o código já estiver em uso. */
  async initRoom(code: string, creatorId: string): Promise<boolean> {
    if (this.room) return false;
    await this.commit(createRoom(code, creatorId, Date.now()));
    return true;
  }

  /** RPC do matchmaking: sala com as 4 vagas reservadas. Falso se o código já estiver em uso. */
  async initMatch(code: string, userIds: string[], prefs: Record<string, MonsterPreference>): Promise<boolean> {
    if (this.room) return false;
    await this.commit(createMatchRoom(code, userIds, prefs, Date.now()));
    return true;
  }

  /** RPC do matchmaking: o jogador ainda está preso a esta sala (não pode entrar em outra partida). */
  async holds(userId: string): Promise<boolean> {
    return this.room ? holdsPlayer(this.room, userId) : false;
  }

  getConnectionTags(_conn: Connection, ctx: ConnectionContext): string[] {
    if (ctx.request.headers.get(SPECTATOR_HEADER) === "1") return [SPECTATOR_TAG];
    return [ctx.request.headers.get(USER_HEADER) ?? "anonimo"];
  }

  async onConnect(conn: Conn, ctx: ConnectionContext) {
    const userId = ctx.request.headers.get(USER_HEADER);
    if (!userId) return conn.close(CloseCode.nao_autenticado, "nao_autenticado");
    if (!this.room) return this.reject(conn, "sala_inexistente");
    if (this.room.cancelled) return conn.close(CloseCode.partida_cancelada, "partida_cancelada");
    if (ctx.request.headers.get(SPECTATOR_HEADER) === "1") return this.connectSpectator(conn, userId);

    // D-75: aparência/skin vêm do inventário, lidas antes de qualquer decisão síncrona (o estado pode mudar durante a espera).
    const visual = this.room.phase === "lobby" ? await fetchVisual(this.env, userId) : undefined;
    if (!this.room) return this.reject(conn, "sala_inexistente");
    const r = join(this.room, userId);
    if (!r.ok) return this.reject(conn, r.error);

    conn.setState({ userId });
    // Reconexão: a conexão nova substitui a antiga do mesmo usuário.
    for (const old of this.getConnections<ConnState>(userId)) {
      if (old.id !== conn.id) old.close(CloseCode.substituida, "substituida");
    }
    let next = r.value.rejoined ? markBack(r.value.state, userId) : r.value.state;
    if (visual !== undefined) next = setVisual(next, userId, visual);
    // Preferência de Monstro enviada na conexão (?pref=), antes do sorteio: o 4º jogador também escolhe.
    const pref = new URL(ctx.request.url).searchParams.get("pref");
    if (pref && next.phase === "lobby") {
      const p = setPreference(next, userId, pref);
      if (p.ok) next = p.value;
    }
    // D-25: começa sozinha com os 4. Na sala do matchmaking (vagas já reservadas), quando os 4 estiverem conectados.
    const allHere = next.seats.every((id) => id === userId || [...this.getConnections<ConnState>(id)].length > 0);
    if (next.phase === "lobby" && next.seats.length === MAX_PLAYERS && allHere) {
      const started = startMatch(next, secureRandomInt, Date.now(), crypto.randomUUID()); // D-25: início automático com 4
      if (started.ok) next = started.value;
    }
    if (next !== this.room) await this.commit(next);
    this.pushSnapshots(); // inclui o snapshot completo para quem reconectou
  }

  // D-74: antiflood por conexão (janela fixa). Jogo normal fica muito abaixo; um cliente adulterado não inunda a sala.
  // shortcut: contagem em memória, zera se o Durable Object hibernar; suficiente contra inundação contínua.
  private janelas = new Map<string, { inicio: number; n: number }>();
  private inundando(connId: string, now = Date.now()): boolean {
    const j = this.janelas.get(connId);
    if (!j || now - j.inicio >= FLOOD_JANELA_MS) {
      this.janelas.set(connId, { inicio: now, n: 1 });
      return false;
    }
    return ++j.n > FLOOD_MAX;
  }

  async onMessage(conn: Conn, raw: WSMessage) {
    const userId = conn.state?.userId;
    const room = this.room;
    if (!userId || !room || conn.state?.spectator) return; // espectador nunca influencia a partida
    if (this.inundando(conn.id)) return send(conn, { t: "error", error: "muitas_mensagens" });
    const m = parseClientMessage(raw);
    if (!m) return send(conn, { t: "error", error: "mensagem_malformada" });
    const now = Date.now();
    const apply = async (r: Result<RoomState>) => {
      if (!r.ok) return send(conn, { t: "error", error: r.error });
      await this.commit(r.value);
      this.pushSnapshots();
    };

    switch (m.t) {
      case "leave": {
        // D-29: no lobby libera a vaga; na partida é abandono definitivo.
        const next = leave(room, userId);
        if (next !== room) await this.commit(next);
        conn.close(CloseCode.saiu, "saiu");
        if (next.cancelled) return this.closeCancelled(); // matchmaking: os outros voltam para a fila
        return this.pushSnapshots(conn.id);
      }
      case "prefer": {
        const r = setPreference(room, userId, m.id);
        if (!r.ok) return send(conn, { t: "error", error: r.error });
        return this.commit(r.value);
      }
      case "chat":
      case "pm": {
        const r = m.t === "chat" ? postPublic(room, userId, m.text, now) : postPrivate(room, userId, m.to, m.text, now);
        if (!r.ok) return send(conn, { t: "error", error: r.error });
        const { state, message } = r.value;
        const ruled = afterMessage(state, message, now); // motor de infecção (regras fixas)
        const candidates = semanticCandidates(ruled, message); // Monstros de mensagem: precisam da revisão semântica
        const next = candidates.length ? holdForClassification(ruled, candidates.map((c) => c.attempt.id), now + CLASSIFY_HOLD_MS) : ruled;
        await this.commit(next, [message], message);
        if (ruled !== state) this.pushSnapshots(); // a mensagem mudou tentativas ou o fim da partida
        else {
          const audience = audienceOf(next, message);
          for (const c of this.getConnections<ConnState>()) {
            if (c.state && !c.state.spectator && (!audience || audience.includes(c.state.userId))) send(c, { t: "msg", message });
          }
        }
        for (const c of candidates) await this.classify(c.attempt, c.intent, message);
        return;
      }
      case "gun": {
        const r = gunAction(room, userId, m.action, m.target, now);
        if (!r.ok) return send(conn, { t: "error", error: r.error });
        const { state, message } = systemMessage(r.value.state, r.value.notice, now);
        await this.commit(state, [message]);
        return this.pushSnapshots();
      }
      case "monster":
        return apply(chooseMonster(room, userId, m.id));
      case "infect":
        return apply(infect(room, userId, m, this.messages, now));
      case "infect_cancel":
        return apply(cancelInfect(room, userId, m.id));
      case "self_infect":
        return apply(selfInfect(room, userId, now));
      case "contest": {
        // Só registra o pedido; nunca muda o estado nem o resultado da partida.
        const contested = new Set((await this.ctx.storage.get<string[]>(CONTESTED_KEY)) ?? []);
        const r = contestDecision(room, userId, m.attempt, m.reason, contested, crypto.randomUUID(), now);
        if (!r.ok) return send(conn, { t: "error", error: r.error });
        contested.add(contestKey(userId, r.request.attempt_id));
        await this.ctx.storage.put({
          [CONTESTED_KEY]: [...contested],
          [`${OUT_PREFIX}r:${r.request.id}`]: { table: "arbitration_requests", row: r.request } satisfies OutboxItem,
        });
        this.pendingAudit++;
        send(conn, { t: "contested", attempt: r.request.attempt_id });
        await this.flushAudit();
        return this.scheduleAlarm();
      }
    }
  }

  async onClose(conn: Conn) {
    this.janelas.delete(conn.id);
    const userId = conn.state?.spectator ? null : conn.state?.userId;
    if (userId && this.room) {
      const stillHere = [...this.getConnections<ConnState>(userId)].some((c) => c.id !== conn.id);
      const next = stillHere ? this.room : markAway(this.room, userId, Date.now()); // D-50: mais de 1 min fora = abandono
      if (next !== this.room) await this.commit(next);
    }
    this.pushSnapshots(conn.id);
  }

  async onAlarm() {
    if (!this.room) return;
    await this.commit(tick(this.room, Date.now())); // também reenvia a fila de arbitragem
    if (this.room.cancelled) return this.closeCancelled();
    this.pushSnapshots(); // também entrega o aviso atrasado da infecção (2 min)
  }

  /** Grava estado e mensagens novas juntos (atômico) antes de qualquer envio e reagenda o alarm. */
  /** Revisão semântica (D-63, Gemma 4 aprovado): vetos locais → IA → fallback local. Na dúvida, não infecta. */
  private classifier(): Classifier {
    return hybridClassifier(this.env.AI ? workersAIClassifier(this.env.AI as unknown as AiRunner) : null);
  }

  private async classify(attempt: Attempt, intent: Intent, message: ChatMessage) {
    const bait = this.messages.find((m) => m.seq === attempt.baitSeq);
    const t0 = Date.now();
    const r = await this.classifier().classify({ bait: bait?.text ?? "", message: message.text, intent });
    const room = this.room;
    if (!room) return;
    const now = Date.now();
    // Observabilidade (wrangler tail / painel): sem o texto das mensagens.
    console.log(JSON.stringify({ evt: "classificacao", match: room.matchId, attempt: attempt.id, layer: r.source, flags: r.flags, decision: confirms(r) ? "permitir" : "bloquear", model: r.model ?? null, ms: now - t0 }));
    const resolved = resolveClassification(room, attempt.id, confirms(r), now);
    const rec = classificationRecord(room, attempt, message, this.messages, r, now);
    await this.commit(resolved, [], message, semanticAudit(r), rec ? [rec] : []);
    // Prazo que venceu durante a análise: aplicado à parte, para o registro não atribuir a falha a esta mensagem.
    const expired = tick(resolved, now);
    if (expired !== resolved) await this.commit(expired);
    if (this.room !== room) this.pushSnapshots();
  }

  /** `trigger`: a mensagem que provocou a mudança; `semantic` e `extra`: dados da revisão semântica para o registro. */
  private async commit(
    state: RoomState, newMessages: ChatMessage[] = [], trigger: ChatMessage | null = null,
    semantic: SemanticAudit | null = null, extra: DecisionRecord[] = [],
  ) {
    const now = Date.now();
    // D-75: fotografias dos acontecimentos, na mesma gravação atômica do estado que as provocou.
    const ev = pendingEvents(state, now);
    if (ev.events.length) {
      state = ev.state;
      newMessages = [...newMessages];
      for (const e of ev.events) {
        const posted = systemMessage(state, EVENT_TEXT[e.kind](e.alvo), now, e);
        state = posted.state;
        newMessages.push(posted.message);
      }
    }
    const entries: Record<string, unknown> = { [STATE_KEY]: state };
    for (const m of newMessages) entries[msgKey(m.seq)] = m;
    // Registros de decisão entram na mesma gravação atômica do estado: não há decisão sem registro.
    const records = [...extra, ...decisionRecords(this.room, state, [...this.messages, ...newMessages], now, trigger, semantic)];
    for (const row of records) {
      entries[`${OUT_PREFIX}d:${row.match_id}:${row.event_key}`] = { table: "match_decisions", row } satisfies OutboxItem;
    }
    await this.ctx.storage.put(entries);
    const wasLive = this.room?.phase === "partida";
    this.room = state;
    // Antes de qualquer await: a chamada ao Presence (RPC) libera outros eventos, que precisam ver estas mensagens.
    this.messages.push(...newMessages);
    if (wasLive !== (state.phase === "partida")) {
      if (wasLive) await this.ctx.storage.put(ENDED_KEY, (this.endedAt = now));
      await this.reportLive(state);
    }
    this.pendingAudit += records.length;
    if (this.pendingAudit > 0) await this.flushAudit();
    await this.scheduleAlarm();
  }

  private async scheduleAlarm() {
    const now = Date.now();
    const spectating = this.room && this.spectators().length > 0 ? nextSpectatorWake(this.room, this.messages, this.endedAt, now) : null;
    const wakes = [this.room ? nextWake(this.room, now) : null, spectating].filter((t): t is number => t !== null);
    const wake = wakes.length ? Math.min(...wakes) : null;
    const retry = this.pendingAudit > 0 && auditEnabled(this.env) ? now + AUDIT_RETRY_MS : null;
    const at = wake === null ? retry : retry === null ? wake : Math.min(wake, retry);
    if (at !== null) await this.ctx.storage.setAlarm(at);
    else await this.ctx.storage.deleteAlarm();
  }

  /** Envia a fila ao Supabase. Falhou → fica na fila para o próximo alarm (nada se perde). */
  private async flushAudit() {
    if (!auditEnabled(this.env)) return;
    const queued = await this.ctx.storage.list<OutboxItem>({ prefix: OUT_PREFIX });
    const byTable = new Map<AuditTable, [string, OutboxItem][]>();
    for (const e of queued) byTable.set(e[1].table, [...(byTable.get(e[1].table) ?? []), e]);
    for (const [table, items] of byTable) {
      try {
        await insertRows(this.env, table, items.map(([, i]) => i.row));
        await this.ctx.storage.delete(items.map(([k]) => k));
      } catch (e) {
        console.error("arbitragem: envio adiado", (e as Error).message);
      }
    }
    this.pendingAudit = (await this.ctx.storage.list({ prefix: OUT_PREFIX })).size;
  }

  /** Contador "jogando agora". Falha aqui nunca afeta a partida. */
  private async reportLive(state: RoomState) {
    try {
      await (await getServerByName(this.env.Presence, "global")).setMatch(state.code, state.phase === "partida" ? state.players.length : 0);
    } catch (e) {
      console.error("contador: falha ao avisar", (e as Error).message);
    }
  }

  /** Formação do matchmaking cancelada: quem está conectado volta para a fila (o app faz isso sozinho). */
  private closeCancelled() {
    for (const c of this.getConnections()) c.close(CloseCode.partida_cancelada, "partida_cancelada");
  }

  private reject(conn: Conn, error: ServerError) {
    send(conn, { t: "error", error });
    conn.close(REJECT_CODE[error] ?? CloseCode.sala_inexistente, error);
  }

  /** Envia a cada conexão a visão filtrada dela. */
  // shortcut: reenvia todas as mensagens visíveis a cada mudança; trocar por envio incremental se as partidas ficarem longas.
  private pushSnapshots(excludeId?: string) {
    if (!this.room) return;
    const live = [...this.getConnections<ConnState>()].filter((c) => c.id !== excludeId && c.state);
    const players = live.filter((c) => !c.state!.spectator);
    const watchers = live.length - players.length;
    const online = new Set(players.map((c) => c.state!.userId));
    const now = Date.now();
    for (const c of players) send(c, { t: "snapshot", snapshot: { ...viewFor(this.room, c.state!.userId, this.messages, online, now), spectators: watchers } });
    if (watchers) {
      const watch: ServerMessage = { t: "watch", snapshot: spectatorView(this.room, this.messages, this.endedAt, now) };
      for (const c of live) if (c.state!.spectator) send(c, watch);
    }
  }

  private spectators() {
    return [...this.getConnections<ConnState>(SPECTATOR_TAG)];
  }

  /** D-72: só assiste partida em andamento (ou nos 3 min finais da transmissão atrasada) e nunca a própria. */
  private async connectSpectator(conn: Conn, userId: string) {
    const room = this.room!;
    const tailOpen = room.phase === "partida" || (this.endedAt !== null && this.endedAt + SPECTATOR_DELAY_MS > Date.now());
    if (!tailOpen || room.seats.includes(userId)) return this.reject(conn, "sala_inexistente");
    conn.setState({ userId, spectator: true });
    this.pushSnapshots();
    await this.scheduleAlarm();
  }
}

function send(conn: Connection, msg: ServerMessage) {
  conn.send(JSON.stringify(msg));
}
