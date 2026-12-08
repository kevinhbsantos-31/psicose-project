import { shuffle, type Rng } from "./random";

export const MAX_PLAYERS = 4;
export const MAX_MESSAGE_LENGTH = 500; // D-28
export const BULLETS = 2; // GDD §4

/** Codinomes (D-75, 20/11/2026): 4 masculinos e 4 femininos, sorteados a cada partida conforme a aparência. Só anonimato. */
export const CODENAMES_M = ["Lucian", "Victor", "Norman", "Fabian"] as const;
export const CODENAMES_F = ["Morgana", "Evelyn", "Esther", "Helena"] as const;
export const CODENAME_POOL = [...CODENAMES_M, ...CODENAMES_F] as const;

/** Aparências-base (PROGRESSAO.md §1). */
export const LOOKS = ["m1", "m2", "m3", "m4", "f1", "f2", "f3", "f4"] as const;
export type Look = (typeof LOOKS)[number];
/** Aparência e skin equipada, lidas pelo servidor do inventário (perfil_visual). */
export interface Visual { look: Look; skin: string | null }

/** Eventos ilustrados no chat público (D-75). Personagens sempre por codinome; a arte vem da aparência/skin do snapshot. */
export type EventKind = "infectado" | "baleado" | "devorado" | "monstro_morto" | "vitoria_monstro";
export interface GameEvent {
  kind: EventKind;
  /** Vítima (infectado, baleado, devorado) ou o Monstro (derrotado ou vencedor). */
  alvo: string;
  atirador?: string;
  /** Monstro morto: sobreviventes. Vitória do Monstro: inocentes mortos. */
  outros?: string[];
  tipo?: MonsterId | null;
}

/** Os 10 Monstros (D-37, D-44). Regras em `docs/INFECCAO.md` §3. */
export const MONSTERS = [
  "concordante", "contestador", "silencioso", "socorro", "delator",
  "confidente", "eco", "reflexo", "anfitriao", "observador",
] as const;
export type MonsterId = (typeof MONSTERS)[number];
/** Monstros com regra de infecção já implementada. D-52: no beta o Monstro escolhe entre estes. */
export const IMPLEMENTED_MONSTERS: readonly MonsterId[] = [
  "silencioso", "eco", "anfitriao", "concordante", "contestador", "socorro", "delator", "confidente",
];

export type Role = "monstro" | "inocente";
export type Phase = "lobby" | "partida" | "encerrada";

/** Resultado da partida (GDD §3, D-31, D-49, D-50). */
export interface MatchResult {
  winner: "inocentes" | "monstro";
  reason: "monstro_abandonou" | "monstro_morto" | "infeccao" | "ultimo_inocente";
  /** Revelado só no fim. */
  monster: { codename: string; type: MonsterId | null };
}

export interface Player {
  userId: string;
  codename: string;
  role: Role;
  /** D-29/D-50: saiu, deslogou ou ficou fora mais de 1 min; não volta. */
  abandoned: boolean;
  /** Falso depois de morrer (tiro) ou abandonar (D-50: abandono conta como morte). */
  alive: boolean;
  /** Infecção real: hora da confirmação; a vítima só vê em `notifyAt` (2 min depois). */
  infectedAt: number | null;
  notifyAt: number | null;
  /** D-50: desde quando está desconectado durante a partida. */
  awaySince: number | null;
  /** D-75: arte do personagem (do inventário, no início da partida). Ausente em estados salvos antes do D-75. */
  look?: Look | null;
  skin?: string | null;
  /** D-75: como saiu do jogo e quem atirou (eventos do chat). */
  cause?: "tiro" | "infeccao" | "abandono";
  shooter?: string;
}

/** GDD §4 e D-49. `holder` é codinome, nunca id de conta. */
export interface Gun {
  holder: string | null;
  bullets: number;
  /** Uma permissão foi dada para o próximo disparo. */
  armed: boolean;
}

/** Tentativa de infecção (INFECCAO.md §2.1). */
export interface Attempt {
  id: number;
  rule: MonsterId;
  target: string;
  baitSeq: number | null;
  /** Eco: palavra exata normalizada. */
  word: string | null;
  openedAt: number;
  endsAt: number | null;
  status: "ativa" | "sucesso" | "falha" | "anulada";
  /** Eco: ocorrências contadas. */
  count: number;
  /** Monstros de mensagem: classificações em andamento. O prazo espera por elas até `holdUntil`. */
  pending: number;
  holdUntil: number;
}

/** Estado completo e autoritativo. Só existe no servidor; nunca é enviado ao cliente. */
export interface RoomState {
  code: string;
  /** Identificador único da partida (arbitragem, D-59). Criado no início; o código da sala pode se repetir. */
  matchId: string | null;
  phase: Phase;
  /** userIds na ordem de entrada. */
  seats: string[];
  /** Preenchido no início da partida, em ordem embaralhada. */
  players: Player[];
  nextMsgSeq: number;
  createdAt: number;
  startedAt: number | null;
  result: MatchResult | null;
  /** D-52: escolhido pelo Monstro no início (ou vindo da preferência do lobby). */
  monsterType: MonsterId | null;
  /** Preferência secreta de cada jogador, caso seja sorteado Monstro. Nunca vai para o snapshot. */
  prefs?: Record<string, MonsterPreference>;
  /** Matchmaking: sala formada pela fila; se os 4 não conectarem até aqui, a formação é cancelada. */
  formingUntil?: number | null;
  /** Formação cancelada (alguém não conectou ou saiu antes do início). Ninguém volta a esta sala. */
  cancelled?: boolean;
  gun: Gun;
  attempts: Attempt[];
  nextAttemptId: number;
  /** Recarga de 60 s depois de uma tentativa fracassada. */
  cooldownUntil: number;
  /** D-54: auto-infecção simulada do Monstro (não conta para vitória); hora em que aparece para ele. */
  fakeNotifyAt: number | null;
  /** D-75: aparência/skin de cada vaga, lida do inventário ao conectar. Nunca vem do app. */
  visuals?: Record<string, Visual | null>;
  /** D-75: eventos já publicados no chat (idempotência). */
  announced?: string[];
}

/** Mensagem gravada. Guarda só codinomes, nunca ids de conta. `to` = null → chat público. */
export interface ChatMessage {
  seq: number;
  at: number;
  from: string;
  to: string | null;
  text: string;
  /** Aviso do jogo (ex.: "Cinza pegou o revólver"). */
  system?: true;
  /** D-75: o remetente já estava infectado publicamente ao enviar ("Fabian (infectado): ..."). */
  infected?: true;
  /** D-75: fotografia do acontecimento. */
  event?: GameEvent;
}

export type RuleError =
  | "sala_cheia"
  | "partida_em_andamento"
  | "abandonou"
  | "jogadores_insuficientes"
  | "fora_da_partida"
  | "mensagem_invalida"
  | "destinatario_invalido"
  | "acao_invalida"
  | "disparo_negado"
  | "monstro_nao_escolhido"
  | "monstro_indisponivel"
  | "em_recarga"
  | "alvo_invalido"
  | "isca_invalida"
  | "limite_de_tentativas";

export type Result<T> = { ok: true; value: T } | { ok: false; error: RuleError };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = <T>(error: RuleError): Result<T> => ({ ok: false, error });

/** A vaga de quem criou a sala já fica reservada. */
export function createRoom(code: string, creatorId: string, now: number): RoomState {
  return {
    code, matchId: null, phase: "lobby", seats: [creatorId], players: [], nextMsgSeq: 1, createdAt: now, startedAt: null, result: null,
    monsterType: null, gun: { holder: null, bullets: BULLETS, armed: false }, attempts: [], nextAttemptId: 1,
    cooldownUntil: 0, fakeNotifyAt: null,
  };
}

/** Entrada ou reconexão. Quem já ocupa uma vaga volta para ela, exceto quem abandonou a partida (D-29). */
export function join(state: RoomState, userId: string): Result<{ state: RoomState; rejoined: boolean }> {
  if (playerOf(state, userId)?.abandoned) return fail("abandonou");
  if (state.seats.includes(userId)) return ok({ state, rejoined: true });
  if (state.phase !== "lobby") return fail("partida_em_andamento");
  if (state.seats.length >= MAX_PLAYERS) return fail("sala_cheia");
  return ok({ state: { ...state, seats: [...state.seats, userId] }, rejoined: false });
}

export type MonsterPreference = MonsterId | "aleatorio";

/** Tempo para os 4 jogadores escolhidos pela fila conectarem à sala. */
export const FORMATION_TIMEOUT_MS = 30_000;

/** Sala criada pelo matchmaking: as 4 vagas já reservadas, com as preferências secretas de cada um. */
export function createMatchRoom(code: string, userIds: readonly string[], prefs: Record<string, MonsterPreference>, now: number): RoomState {
  return { ...createRoom(code, userIds[0]!, now), seats: [...userIds], prefs: { ...prefs }, formingUntil: now + FORMATION_TIMEOUT_MS };
}

/** A formação falhou: a sala acaba sem partida e os jogadores voltam para a fila. */
export function cancelFormation(state: RoomState): RoomState {
  return state.phase === "lobby" ? { ...state, phase: "encerrada", cancelled: true } : state;
}

/** Jogador ainda preso a esta sala (formação em curso ou partida em andamento, sem ter abandonado). */
export function holdsPlayer(state: RoomState, userId: string): boolean {
  if (state.cancelled || state.phase === "encerrada" || !state.seats.includes(userId)) return false;
  return !playerOf(state, userId)?.abandoned;
}

/** Preferência de Monstro: só no lobby, só quem tem vaga. Pode mudar até a partida começar. */
export function setPreference(state: RoomState, userId: string, pref: unknown): Result<RoomState> {
  if (state.phase !== "lobby" || !state.seats.includes(userId)) return fail("acao_invalida");
  if (pref !== "aleatorio" && !IMPLEMENTED_MONSTERS.includes(pref as MonsterId)) return fail("monstro_indisponivel");
  return ok({ ...state, prefs: { ...state.prefs, [userId]: pref as MonsterPreference } });
}

/** D-25: começa sozinha quando a 4ª vaga é ocupada. Sorteio secreto de 1 Monstro + 3 Inocentes. */
export function startMatch(state: RoomState, rng: Rng, now: number, matchId: string | null = null): Result<RoomState> {
  if (state.phase !== "lobby") return fail("partida_em_andamento");
  if (state.seats.length !== MAX_PLAYERS) return fail("jogadores_insuficientes");

  const order = shuffle(state.seats, rng); // a ordem dos jogadores não revela a ordem de entrada
  const codenames = pickCodenames(order.map((uid) => state.visuals?.[uid]?.look ?? null), rng);
  const monster = rng(MAX_PLAYERS);
  const players = order.map((uid, i): Player => ({
    userId: uid,
    codename: codenames[i]!,
    look: state.visuals?.[uid]?.look ?? null,
    skin: state.visuals?.[uid]?.skin ?? null,
    role: i === monster ? "monstro" : "inocente",
    abandoned: false,
    alive: true,
    infectedAt: null,
    notifyAt: null,
    awaySince: null,
  }));
  // Preferência do sorteado; sem preferência, ele escolhe na partida (D-52).
  const pref = state.prefs?.[players.find((p) => p.role === "monstro")!.userId];
  const monsterType = pref === "aleatorio" ? IMPLEMENTED_MONSTERS[rng(IMPLEMENTED_MONSTERS.length)]! : (pref ?? null);
  return ok({ ...state, matchId, phase: "partida", players, startedAt: now, monsterType });
}

/** Codinome compatível com a aparência (m → masculino, f → feminino); sem aparência, qualquer um que sobrou. */
export function pickCodenames(looks: readonly (Look | null)[], rng: Rng): string[] {
  const m = shuffle(CODENAMES_M, rng);
  const f = shuffle(CODENAMES_F, rng);
  const out = looks.map((l) => (l === null ? undefined : l.startsWith("f") ? f.shift() : m.shift()));
  const rest = shuffle([...m, ...f], rng);
  return out.map((c) => c ?? rest.shift()!);
}

/** D-75: grava a aparência lida do inventário (só no lobby, só para quem tem vaga). */
export function setVisual(state: RoomState, userId: string, visual: Visual | null): RoomState {
  if (state.phase !== "lobby" || !state.seats.includes(userId)) return state;
  return { ...state, visuals: { ...state.visuals, [userId]: visual } };
}

/** Valida a linha de perfil_visual vinda do banco. Qualquer coisa fora do formato vira "sem perfil visual". */
export function parseVisual(row: unknown): Visual | null {
  const r = row as { aparencia?: unknown; skin_equipada?: unknown } | null;
  if (!r || !LOOKS.includes(r.aparencia as Look)) return null;
  const skin = typeof r.skin_equipada === "string" && /^[\w-]{1,64}$/.test(r.skin_equipada) ? r.skin_equipada : null;
  return { look: r.aparencia as Look, skin };
}

function validText(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const t = text.trim();
  return t.length > 0 && t.length <= MAX_MESSAGE_LENGTH ? t : null;
}

export function playerOf(state: RoomState, userId: string): Player | undefined {
  return state.players.find((p) => p.userId === userId);
}

/** Chat público (D-28: só durante a partida). */
export function postPublic(state: RoomState, userId: string, text: unknown, now: number) {
  return post(state, userId, null, text, now);
}

/** Mensagem privada entre dois jogadores vivos, endereçada por codinome. */
export function postPrivate(state: RoomState, userId: string, toCodename: unknown, text: unknown, now: number) {
  const me = playerOf(state, userId);
  if (state.phase !== "partida" || !me || !me.alive) return fail<Posted>("fora_da_partida");
  const target = state.players.find((p) => p.codename === toCodename);
  if (!target || target.userId === userId || !target.alive) return fail<Posted>("destinatario_invalido");
  return post(state, userId, target.codename, text, now);
}

type Posted = { state: RoomState; message: ChatMessage };

function post(state: RoomState, userId: string, to: string | null, text: unknown, now: number): Result<Posted> {
  const me = playerOf(state, userId);
  if (state.phase !== "partida" || !me || !me.alive) return fail("fora_da_partida");
  const t = validText(text);
  if (t === null) return fail("mensagem_invalida");
  const infected = me.notifyAt !== null && now >= me.notifyAt;
  const message: ChatMessage = { seq: state.nextMsgSeq, at: now, from: me.codename, to, text: t, ...(infected ? { infected: true as const } : {}) };
  return ok({ state: { ...state, nextMsgSeq: state.nextMsgSeq + 1 }, message });
}

/** Aviso público do jogo no chat. */
export function systemMessage(state: RoomState, text: string, now: number, event?: GameEvent): Posted {
  const message: ChatMessage = { seq: state.nextMsgSeq, at: now, from: "", to: null, text, system: true, ...(event ? { event } : {}) };
  return { state: { ...state, nextMsgSeq: state.nextMsgSeq + 1 }, message };
}

/** O destinatário de uma mensagem: null = todos; senão, os userIds do remetente e do destinatário. */
export function audienceOf(state: RoomState, message: ChatMessage): string[] | null {
  if (message.to === null) return null;
  return state.players.filter((p) => p.alive && (p.codename === message.from || p.codename === message.to)).map((p) => p.userId);
}

export function canSee(message: ChatMessage, viewerCodename: string | undefined): boolean {
  return message.to === null || (viewerCodename !== undefined && (message.from === viewerCodename || message.to === viewerCodename));
}

/** Só para o Monstro: as próprias tentativas e quem ele já infectou. */
export interface MonsterView {
  type: MonsterId | null;
  available: readonly MonsterId[];
  cooldownUntil: number;
  attempts: Attempt[];
  infected: string[];
  selfInfected: boolean;
}

/** O que um jogador pode ver. Nunca contém ids de conta nem o papel dos outros. */
export interface Snapshot {
  code: string;
  phase: Phase;
  maxPlayers: number;
  /** Lobby: vagas ocupadas, sem identidade (D-26). */
  seats: { you: boolean; online: boolean }[];
  /** Partida: o próprio codinome, papel e estado. `infected` só aparece 2 min depois da confirmação. */
  me: { codename: string; role: Role; alive: boolean; infected: boolean; monster: MonsterView | null } | null;
  /** Partida: codinomes de todos, sem papéis. */
  /** `infected`: público para todos quando a vítima é avisada (2 min após a confirmação). Só infecção real. */
  players: { codename: string; online: boolean; you: boolean; abandoned: boolean; alive: boolean; infected: boolean; look: Look | null; skin: string | null }[];
  gun: Gun | null;
  messages: ChatMessage[];
  /** Fase "encerrada": quem venceu e por quê. */
  result: MatchResult | null;
  /** Número da partida, para contestação (D-59). Só depois do início. */
  matchId: string | null;
  /** Fase "encerrada": decisões de infecção que podem ser contestadas. Sem dados da IA nem ids de conta. */
  decisions: DecisionSummary[];
  /** D-72: quantos espectadores estão assistindo (os jogadores são avisados). Preenchido pela sala. */
  spectators?: number;
}

export interface DecisionSummary {
  id: number;
  rule: MonsterId;
  target: string;
  status: Exclude<Attempt["status"], "ativa">;
  at: number;
}

export function viewFor(
  state: RoomState, userId: string, messages: readonly ChatMessage[], online: ReadonlySet<string>, now = Date.now(),
): Snapshot {
  const me = playerOf(state, userId);
  const isMonster = me?.role === "monstro";
  const seen = (at: number | null) => at !== null && now >= at;
  return {
    code: state.code,
    phase: state.phase,
    maxPlayers: MAX_PLAYERS,
    seats: state.seats.map((id) => ({ you: id === userId, online: online.has(id) })),
    me: me
      ? {
          codename: me.codename,
          role: me.role,
          alive: me.alive,
          infected: seen(me.notifyAt) || (isMonster && seen(state.fakeNotifyAt)),
          monster: isMonster
            ? {
                type: state.monsterType,
                available: IMPLEMENTED_MONSTERS,
                cooldownUntil: state.cooldownUntil,
                attempts: state.attempts,
                infected: state.players.filter((p) => p.infectedAt !== null).map((p) => p.codename),
                selfInfected: state.fakeNotifyAt !== null,
              }
            : null,
        }
      : null,
    players: state.players.map((p) => ({
      codename: p.codename,
      online: online.has(p.userId),
      you: p.userId === userId,
      abandoned: p.abandoned,
      alive: p.alive,
      infected: seen(p.notifyAt),
      look: p.look ?? null,
      skin: p.skin ?? null,
    })),
    gun: state.phase === "lobby" ? null : state.gun,
    // D-55: eliminados só veem o chat público.
    messages: messages.filter((m) => (me && !me.alive ? m.to === null : canSee(m, me?.codename))),
    result: state.result ?? null,
    matchId: state.phase === "lobby" ? null : state.matchId,
    decisions:
      state.phase === "encerrada"
        ? state.attempts.flatMap((a) => (a.status === "ativa" ? [] : [{ id: a.id, rule: a.rule, target: a.target, status: a.status, at: a.endsAt ?? a.openedAt }]))
        : [],
  };
}
