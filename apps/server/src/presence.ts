import { CloseCode, type StatsMessage } from "@psicose/rules";
import { Server, type Connection, type ConnectionContext } from "partyserver";
import { USER_HEADER } from "./auth";

type Conn = Connection<{ userId: string }>;
type MatchEntry = { players: number; at: number };

const MATCH_PREFIX = "m:";
/** Sala que nunca avisou o fim (falha rara) deixa de contar depois disto. */
const MATCH_STALE_MS = 6 * 60 * 60_000;

/**
 * Contador público (um único DO "global"). Online = contas distintas com o app aberto (conexão aqui).
 * Jogando = jogadores das partidas em andamento, informados pelas salas (setMatch).
 */
export class Presence extends Server<Env> {
  static options = { hibernate: true };

  async onConnect(conn: Conn, ctx: ConnectionContext) {
    const userId = ctx.request.headers.get(USER_HEADER);
    if (!userId) return conn.close(CloseCode.nao_autenticado, "nao_autenticado");
    conn.setState({ userId });
    await this.pushStats();
  }

  async onClose(conn: Conn) {
    await this.pushStats(conn.id);
  }

  /** RPC das salas: jogadores na partida `code` (0 = terminou). */
  async setMatch(code: string, players: number) {
    if (players > 0) await this.ctx.storage.put<MatchEntry>(MATCH_PREFIX + code, { players, at: Date.now() });
    else await this.ctx.storage.delete(MATCH_PREFIX + code);
    await this.pushStats();
  }

  /** RPC do Worker (/spectate): códigos das partidas em andamento. */
  async liveMatches(): Promise<string[]> {
    const now = Date.now();
    return [...(await this.ctx.storage.list<MatchEntry>({ prefix: MATCH_PREFIX })).entries()]
      .filter(([, m]) => m.at + MATCH_STALE_MS > now)
      .map(([k]) => k.slice(MATCH_PREFIX.length));
  }

  /** RPC do Worker (GET /stats) e dos testes. */
  async stats(excludeId?: string): Promise<StatsMessage> {
    const users = new Set([...this.getConnections<{ userId: string }>()].filter((c) => c.id !== excludeId && c.state).map((c) => c.state!.userId));
    const now = Date.now();
    let playing = 0;
    for (const m of (await this.ctx.storage.list<MatchEntry>({ prefix: MATCH_PREFIX })).values()) {
      if (m.at + MATCH_STALE_MS > now) playing += m.players;
    }
    return { t: "stats", online: users.size, playing };
  }

  // shortcut: envia o contador a todos a cada entrada/saída (O(n) por evento); agrupar num alarm se passar de milhares online.
  private async pushStats(excludeId?: string) {
    const msg = JSON.stringify(await this.stats(excludeId));
    for (const c of this.getConnections()) if (c.id !== excludeId) c.send(msg);
  }
}
