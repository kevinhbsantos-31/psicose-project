// Teste de capacidade no STAGING real (só staging): login das contas de teste + 10 jogadores simultâneos.
//   1. todas as contas de TEST_USERS entram no Supabase de staging;
//   2. as 10 primeiras abrem a fila ao mesmo tempo → 2 partidas (códigos diferentes) e 2 na fila;
//   3. as 8 conectam às salas, as 2 partidas começam, o chat da sala A não aparece na sala B;
//   4. dois jogadores da sala B saem; eles e os 2 da fila formam a 3ª partida; todos saem no fim.
// Rodar na raiz:  node --env-file=.env.staging-test apps/server/scripts/capacidade-staging.mjs
// Não mostra senhas nem tokens. Saídas de partida contam como abandono, só no staging.
const { PSICOSE_SERVER_URL: server, SUPABASE_URL: sb, SUPABASE_PUBLISHABLE_KEY: key, TEST_USERS } = process.env;
const die = (m) => { console.error("FALHOU:", m); process.exit(1); };
if (!server || !sb || !key || !TEST_USERS) die("faltam variáveis no .env.staging-test");
if (!server.includes("staging")) die("recusado: o servidor não é o de staging");
const users = TEST_USERS.split(",").map((u) => { const i = u.indexOf(":"); return { email: u.slice(0, i), password: u.slice(i + 1) }; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (m) => console.log("ok  ", m);

async function signIn({ email, password }) {
  const r = await fetch(`${sb}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: key, "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  const j = await r.json().catch(() => ({}));
  return r.ok ? j.access_token : { email, erro: j.error_description ?? j.msg ?? r.status };
}

class Player {
  constructor(name, token) { Object.assign(this, { name, token, inbox: [], snap: null, code: null }); }
  open(path, extra = {}) {
    const u = new URL(`/parties/${path}`, server); u.protocol = "wss:"; u.searchParams.set("token", this.token);
    for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    this.ws = new WebSocket(u);
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === "snapshot") this.snap = m.snapshot; else this.inbox.push(m);
      if (m.t === "matched") this.code = m.code;
    };
    return new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = () => rej(new Error(`websocket ${this.name}`)); });
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  close() { try { this.ws.close(); } catch {} }
}
async function until(pred, what, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (pred()) return;
  die(`tempo esgotado: ${what}`);
}

const health = await (await fetch(`${server}/health`)).json();
if (health.env !== "staging") die(`ambiente ${health.env}`);
ok("servidor de staging no ar");

// 1. Logins
const tokens = await Promise.all(users.map(signIn));
const bad = tokens.filter((t) => typeof t !== "string");
for (const b of bad) console.log("ERRO login", b.email, "→", b.erro);
console.log(`${bad.length ? "FALHA" : "ok  "} ${users.length - bad.length} de ${users.length} contas entraram`);
if (users.length < 10 || tokens.slice(0, 10).some((t) => typeof t !== "string")) die("as 10 primeiras contas precisam entrar");

// 2. Fila simultânea
const ps = tokens.slice(0, 10).map((t, i) => new Player(`jogador ${i + 1}`, t));
await Promise.all(ps.map((p) => p.open("matchmaker/global", { pref: "aleatorio" })));
await until(() => ps.filter((p) => p.code).length >= 8, "8 jogadores chamados");
await sleep(1500);
const groups = new Map();
for (const p of ps) if (p.code) groups.set(p.code, [...(groups.get(p.code) ?? []), p]);
const waiting = ps.filter((p) => !p.code);
if (groups.size !== 2 || [...groups.values()].some((g) => g.length !== 4)) die(`grupos errados: ${[...groups.values()].map((g) => g.length)}`);
if (waiting.length !== 2) die(`${waiting.length} na fila (esperado 2)`);
const lastQueue = waiting.map((p) => p.inbox.filter((m) => m.t === "queue").at(-1)?.waiting);
ok(`2 partidas (${[...groups.keys()].join(", ")}) com 4 jogadores cada; ${waiting.map((p) => p.name).join(" e ")} na fila (fila informa ${lastQueue[0]})`);

// 3. Salas
const [A, B] = [...groups.values()];
for (const p of [...A, ...B]) p.close();
await Promise.all([...A, ...B].map((p) => p.open(`room/${p.code}`)));
await until(() => [...A, ...B].every((p) => p.snap?.phase === "partida"), "as 2 partidas começarem", 40_000);
if (A[0].snap.matchId === B[0].snap.matchId) die("as duas partidas têm o mesmo identificador");
for (const g of [A, B]) if (g.filter((p) => p.snap.me.role === "monstro").length !== 1) die("sala sem exatamente 1 Monstro");
ok(`as 2 partidas começaram, cada uma com seu identificador e 1 Monstro`);
const secret = `teste de isolamento ${Date.now()}`;
A[0].send({ t: "chat", text: secret });
const seen = (p) => JSON.stringify(p.snap).includes(secret) || JSON.stringify(p.inbox).includes(secret);
await until(() => A.slice(1).every(seen), "mensagem chegar aos outros 3 da sala A");
await sleep(1500);
if (B.some(seen)) die("mensagem da sala A apareceu na sala B");
ok("chat isolado: a mensagem da sala A não chegou à sala B");

// 4. Dois saem da sala B (Inocentes) e voltam à fila: com os 2 que esperavam, formam a 3ª partida.
const leavers = B.filter((p) => p.snap.me.role !== "monstro").slice(0, 2);
for (const p of leavers) p.send({ t: "leave" });
await sleep(1500);
for (const p of leavers) { p.close(); p.code = null; p.inbox = []; }
await Promise.all(leavers.map((p) => p.open("matchmaker/global")));
await until(() => [...leavers, ...waiting].every((p) => p.code), "3ª partida formar");
const third = new Set([...leavers, ...waiting].map((p) => p.code));
if (third.size !== 1 || groups.has([...third][0])) die("3ª partida não ficou numa sala nova e única");
ok(`os 2 da fila entraram na 3ª partida (${[...third][0]}) junto com os 2 que saíram da sala B`);

// Limpeza: todos saem (abandono no staging).
for (const p of [...A, ...B]) if (!leavers.includes(p)) { try { p.send({ t: "leave" }); } catch {} }
await sleep(800);
for (const p of ps) p.close();
console.log("\nTeste de capacidade concluído.");
process.exit(0);
