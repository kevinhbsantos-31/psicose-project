import { generateRoomCode, isRoomCode, secureRandomInt } from "@psicose/rules";
import { getServerByName, routePartykitRequest } from "partyserver";
import { bearer, USER_HEADER, verifyUser } from "./auth";
import { canSpectate, SPECTATOR_HEADER } from "./entitlement";

export { Matchmaker } from "./matchmaker";
export { Presence } from "./presence";
export { Room } from "./room";

// API só de JSON: nada aqui deve ser interpretado como outro tipo, embutido em página ou guardado em cache compartilhado.
const SEGURANCA = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Cache-Control": "no-store" };
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { ...SEGURANCA, ...extra } });
const muitas = () => json({ error: "muitas_requisicoes" }, 429, { "Retry-After": "60" });

/** D-74: limite por chave (IP ou conta). Sem o binding (ex.: ambiente sem a configuração), não bloqueia. */
async function excedeu(limite: RateLimit | undefined, chave: string): Promise<boolean> {
  if (!limite) return false;
  return !(await limite.limit({ key: chave })).success;
}

async function createRoom(req: Request, env: Env): Promise<Response> {
  const userId = await verifyUser(bearer(req), env);
  if (!userId) return json({ error: "nao_autenticado" }, 401);
  // shortcut: sem limite de criação por usuário; adicionar rate limit antes do lançamento público.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateRoomCode(secureRandomInt);
    const room = await getServerByName(env.Room, code);
    if (await room.initRoom(code, userId)) return json({ code }, 201);
  }
  return json({ error: "indisponivel" }, 503);
}

/** D-72: sorteia uma partida em andamento (o espectador não escolhe), nunca uma em que ele joga. */
async function spectate(req: Request, env: Env): Promise<Response> {
  const userId = await verifyUser(bearer(req), env);
  if (!userId) return json({ error: "nao_autenticado" }, 401);
  if (await excedeu(env.LIMITE_USUARIO, `espectar:${userId}`)) return muitas();
  if (!(await canSpectate(env, userId))) return json({ error: "sem_acesso" }, 403);
  const codes = await (await getServerByName(env.Presence, "global")).liveMatches();
  while (codes.length) {
    const [code] = codes.splice(secureRandomInt(codes.length), 1);
    if (!(await (await getServerByName(env.Room, code!)).holds(userId))) return json({ code });
  }
  return json({ error: "sem_partidas" }, 404);
}

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/health") return json({ ok: true });
    // Antes de qualquer verificação cara (JWT, Durable Object, Supabase): limite por IP.
    if (await excedeu(env.LIMITE_IP, `ip:${req.headers.get("cf-connecting-ip") ?? "local"}`)) return muitas();
    // Contador público do site (só números agregados, nada de identificação).
    if (url.pathname === "/stats" && req.method === "GET") {
      const { online, playing } = await (await getServerByName(env.Presence, "global")).stats();
      return json({ online, playing }, 200, { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=15" });
    }
    // Salas manuais por código foram substituídas pelo matchmaking; ficam só no ambiente local (testes automatizados).
    if (url.pathname === "/rooms" && req.method === "POST" && env.ENVIRONMENT === "development") return createRoom(req, env);
    if (url.pathname === "/spectate" && req.method === "POST") return spectate(req, env);

    const routed = await routePartykitRequest(req, env, {
      // WebSocket: /parties/room/<CÓDIGO>?token=<JWT>
      onBeforeConnect: async (r, lobby) => {
        // /parties/matchmaker/global = fila; /parties/presence/global = contador; /parties/room/<CÓDIGO> = sala formada pela fila.
        const valid = lobby.className === "Room" ? isRoomCode(lobby.name) : lobby.name === "global";
        if (!valid) return json({ error: "sala_inexistente" }, 404);
        const params = new URL(r.url).searchParams;
        const userId = await verifyUser(params.get("token"), env);
        if (!userId) return json({ error: "nao_autenticado" }, 401);
        if (await excedeu(env.LIMITE_USUARIO, `conectar:${userId}`)) return muitas();
        const headers = new Headers(r.headers);
        headers.set(USER_HEADER, userId); // sobrescreve qualquer valor forjado pelo cliente
        headers.delete(SPECTATOR_HEADER);
        if (lobby.className === "Room" && params.get("watch") === "1") {
          if (!(await canSpectate(env, userId))) return json({ error: "sem_acesso" }, 403);
          headers.set(SPECTATOR_HEADER, "1");
        }
        return new Request(r, { headers });
      },
      // A sala só aceita WebSocket.
      onBeforeRequest: () => json({ error: "nao_encontrado" }, 404),
    });
    return routed ?? json({ error: "nao_encontrado" }, 404);
  },
} satisfies ExportedHandler<Env>;
