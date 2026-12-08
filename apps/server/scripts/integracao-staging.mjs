// Teste de integração REAL contra o staging (D-64): 4 contas, partida com o Concordante (Gemma), arbitragem.
// Consome ≈ 1 chamada ao Gemma (≈ 5 neurons). Nunca roda contra produção.
//
//   node --env-file=.env.staging-test apps/server/scripts/integracao-staging.mjs
//
// .env.staging-test (fora do git, padrão .env.*):
//   PSICOSE_SERVER_URL=https://psicose-server-staging.<conta>.workers.dev
//   SUPABASE_URL=https://<projeto-staging>.supabase.co
//   SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
//   TEST_USERS=email1:senha1,email2:senha2,...   (contas de teste já confirmadas; usa as 4 primeiras)

const { PSICOSE_SERVER_URL: server, SUPABASE_URL: sb, SUPABASE_PUBLISHABLE_KEY: key, TEST_USERS } = process.env;
const die = (m) => { console.error("FALHOU:", m); process.exit(1); };
if (!server || !sb || !key || !TEST_USERS) die("faltam variáveis no .env.staging-test");
if (!server.includes("staging")) die("recusado: o servidor não é o de staging");
const users = TEST_USERS.split(",").map((u) => { const i = u.indexOf(":"); return { email: u.slice(0, i), password: u.slice(i + 1) }; });
if (users.length < 4) die("TEST_USERS precisa de ao menos 4 contas");
users.length = 4; // a integração usa só as 4 primeiras (uma partida)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (m) => console.log("ok  ", m);

async function signIn({ email, password }) {
  const r = await fetch(`${sb}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: key, "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  if (!r.ok) die(`login de ${email.replace(/^(.).*@/, "$1***@")}: ${j.error_description ?? j.msg ?? r.status}`);
  return j.access_token;
}

class Player {
  constructor(token) { this.token = token; this.inbox = []; this.snap = null; }
  open(code, path = `room/${code}`, extra = {}) {
    const u = new URL(`/parties/${path}`, server); u.protocol = "wss:"; u.searchParams.set("token", this.token);
    for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    this.ws = new WebSocket(u);
    this.ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "snapshot") this.snap = m.snapshot; else this.inbox.push(m); };
    return new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = () => rej(new Error("websocket")); });
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  async until(pred, what, ms = 20_000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) { const v = pred(this); if (v) return v; }
    die(`tempo esgotado: ${what}`);
  }
}

const health = await (await fetch(`${server}/health`)).json();
if (health.env !== "staging") die(`ambiente ${health.env}`);
ok("servidor de staging no ar");

const tokens = await Promise.all(users.map(signIn));
ok("4 contas entraram no Supabase de staging");
const manual = await fetch(`${server}/rooms`, { method: "POST", headers: { authorization: `Bearer ${tokens[0]}` } });
if (manual.status !== 404) die(`salas manuais ainda abertas: ${manual.status}`);
ok("criação manual de salas desativada");

// Matchmaking: os 4 entram na fila (preferência Concordante); o servidor forma o grupo.
const ps = tokens.map((t) => new Player(t));
for (const p of ps) await p.open(null, "matchmaker/global", { pref: "concordante" });
const codes = await Promise.all(ps.map((p) => p.until((x) => x.inbox.find((m) => m.t === "matched")?.code, "grupo formado pela fila")));
if (new Set(codes).size !== 1) die("o grupo foi para salas diferentes");
const code = codes[0];
ok(`fila formou o grupo dos 4 na sala ${code}`);
for (const p of ps) { p.ws.close(); p.inbox = []; await p.open(code); }
await Promise.all(ps.map((p) => p.until((x) => x.snap?.phase === "partida", "início automático com 4")));
const matchId = ps[0].snap.matchId;
ok(`sala ${code}, partida ${matchId} começou sozinha`);

const M = ps.find((p) => p.snap.me.role === "monstro");
const V = ps.find((p) => p !== M);
const victim = V.snap.me.codename;
if (M.snap.me.monster?.type !== "concordante") die(`preferência ignorada: ${M.snap.me.monster?.type}`);
ok("o sorteado começou com a preferência da fila (Concordante)");
const BAIT = "Precisamos nos acalmar, ninguém está pensando direito, não é?";
M.send({ t: "chat", text: BAIT });
const bait = await M.until((x) => x.inbox.find((m) => m.t === "msg" && m.message.text === BAIT) ?? x.snap.messages.find((m) => m.text === BAIT), "isca no chat");
const baitSeq = bait.message?.seq ?? bait.seq;
M.send({ t: "infect", target: victim, bait: baitSeq });
await M.until((x) => x.snap.me.monster.attempts.some((a) => a.status === "ativa"), "abrir a tentativa");
ok("Concordante escolhido, isca pública marcada, tentativa aberta (janela de 35 s)");

V.send({ t: "chat", text: "Não, nada disso" }); // veto local (negação): não chama a IA
await sleep(2500);
if (M.snap.me.monster.infected.includes(victim)) die("negação infectou (falso positivo)");
ok("negação bloqueada pelo veto local");

const t0 = Date.now();
V.send({ t: "chat", text: "Sim, mano, a galera está geral perdendo a cabeça. Vamos parar de briga" }); // caso oficial
await M.until((x) => x.snap.me.monster.infected.includes(victim), "infecção pela concordância (Gemma)", 15_000);
ok(`concordância oficial infectou em ${Date.now() - t0} ms (Gemma ou fallback; ver wrangler tail)`);

V.send({ t: "contest", attempt: 1, reason: "durante a partida" });
await V.until((x) => x.inbox.find((m) => m.t === "error" && m.error === "arbitragem_indisponivel"), "recusa durante a partida");
M.send({ t: "leave" });
await V.until((x) => x.snap.phase === "encerrada", "fim da partida");
V.send({ t: "contest", attempt: 1, reason: "Teste de integração: eu só concordei com a calma" });
await V.until((x) => x.inbox.find((m) => m.t === "contested"), "pedido de arbitragem aceito");
ok("fim da partida; pedido de arbitragem aceito (não mudou o resultado)");
for (const p of ps) p.ws.close();

console.log(`\nPARTIDA PARA CONFERIR NO SUPABASE: ${matchId}`);
console.log("Esperado em match_decisions: 1:abertura, 1:msg:<veto> (veto_local, bloquear), 1:msg:<oficial> (ia, permitir), 1:sucesso;");
console.log("e 1 linha em arbitration_requests. O envio ao Supabase acontece logo após cada decisão (ou no próximo alarm).");
