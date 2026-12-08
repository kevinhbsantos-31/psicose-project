import {
  CloseCode, generateRoomCode, IMPLEMENTED_MONSTERS, MAX_PLAYERS, QUEUE_MAX_MS, secureRandomInt,
  type MonsterId, type MonsterPreference, type QueueMessage,
} from "@psicose/rules";
import { getServerByName, Server, type Connection, type ConnectionContext } from "partyserver";
import { USER_HEADER } from "./auth";

/** Estado de cada conexão na fila (sobrevive à hibernação). `taken`: já escolhido para um grupo. */
interface Waiting {
  userId: string;
  pref: MonsterPreference;
  since: number;
  taken?: boolean;
}
type Conn = Connection<Waiting>;

/** Sala atual de cada jogador, para não entrar em duas partidas ao mesmo tempo. */
const ASSIGN_PREFIX = "a:";
const send = (c: Connection, m: QueueMessage) => c.send(JSON.stringify(m));

/**
 * Fila de matchmaking: um único Durable Object ("global") — ele é a autoridade que forma os grupos, então não há
 * grupos duplicados. Só entra quem abriu a busca no app (conexão aberta aqui); fechar o app ou cancelar tira da fila.
 */
export class Matchmaker extends Server<Env> {
  static options = { hibernate: true };

  async onConnect(conn: Conn, ctx: ConnectionContext) {
    const userId = ctx.request.headers.get(USER_HEADER);
    if (!userId) return conn.close(CloseCode.nao_autenticado, "nao_autenticado");

    // Já está numa partida (ou formação) em andamento → volta para ela, não entra na fila.
    const code = await this.ctx.storage.get<string>(ASSIGN_PREFIX + userId);
    if (code) {
      if (await (await getServerByName(this.env.Room, code)).holds(userId)) {
        send(conn, { t: "matched", code });
        return conn.close(1000, "matched");
      }
      await this.ctx.storage.delete(ASSIGN_PREFIX + userId);
    }

    // Uma busca por jogador: a conexão nova substitui a antiga (outro aparelho ou reconexão).
    for (const old of this.waiting()) {
      if (old.state!.userId === userId && old.id !== conn.id) old.close(CloseCode.fila_substituida, "fila_substituida");
    }
    const pref = new URL(ctx.request.url).searchParams.get("pref");
    conn.setState({
      userId,
      pref: pref === "aleatorio" || IMPLEMENTED_MONSTERS.includes(pref as MonsterId) ? (pref as MonsterPreference) : "aleatorio",
      since: Date.now(),
    });
    await this.formGroups();
    this.broadcastStatus();
    await this.scheduleExpiry();
  }

  onClose(conn: Conn) {
    this.broadcastStatus(conn.id);
  }

  /** Tempo máximo na fila: ninguém fica preso indefinidamente. */
  async onAlarm() {
    const now = Date.now();
    for (const c of this.waiting()) if (c.state!.since + QUEUE_MAX_MS <= now) c.close(CloseCode.fila_expirada, "fila_expirada");
    this.broadcastStatus();
    await this.scheduleExpiry();
  }

  /** RPC (testes e diagnóstico): quantos estão procurando partida. */
  async waitingCount(): Promise<number> {
    return this.waiting().length;
  }

  /** Na fila: tem estado, não foi escolhido e a conta não está num grupo em formação (busca duplicada no meio da formação). */
  private waiting(): Conn[] {
    const all = [...this.getConnections<Waiting>()].filter((c) => c.state);
    const taken = new Set(all.filter((c) => c.state!.taken).map((c) => c.state!.userId));
    return all.filter((c) => !c.state!.taken && !taken.has(c.state!.userId));
  }

  private async formGroups() {
    for (;;) {
      const group = this.waiting().sort((a, b) => a.state!.since - b.state!.since).slice(0, MAX_PLAYERS);
      if (group.length < MAX_PLAYERS) return;
      // Marca antes de qualquer await: uma conexão que chegar no meio não pega os mesmos jogadores.
      for (const c of group) c.setState({ ...c.state!, taken: true });
      const ids = group.map((c) => c.state!.userId);
      const prefs = Object.fromEntries(group.map((c) => [c.state!.userId, c.state!.pref]));
      let code: string | null = null;
      for (let i = 0; i < 5 && !code; i++) {
        const candidate = generateRoomCode(secureRandomInt);
        if (await (await getServerByName(this.env.Room, candidate)).initMatch(candidate, ids, prefs)) code = candidate;
      }
      if (!code) {
        // Falha ao criar a sala: devolve todos para a fila na mesma ordem.
        for (const c of group) c.setState({ ...c.state!, taken: false });
        console.error("matchmaking: sala não criada");
        return;
      }
      await this.ctx.storage.put(Object.fromEntries(ids.map((id) => [ASSIGN_PREFIX + id, code])));
      // Buscas da mesma conta abertas durante a formação também vão para a sala (nunca duas vagas para uma conta).
      const extra = [...this.getConnections<Waiting>()].filter((c) => c.state && !c.state.taken && ids.includes(c.state.userId));
      for (const c of [...group, ...extra]) {
        send(c, { t: "matched", code });
        c.close(1000, "matched");
      }
    }
  }

  private broadcastStatus(closing?: string) {
    const list = this.waiting().filter((c) => c.id !== closing);
    for (const c of list) send(c, { t: "queue", waiting: list.length, since: c.state!.since });
  }

  private async scheduleExpiry() {
    const list = this.waiting();
    if (list.length) await this.ctx.storage.setAlarm(Math.min(...list.map((c) => c.state!.since)) + QUEUE_MAX_MS);
    else await this.ctx.storage.deleteAlarm();
  }
}
