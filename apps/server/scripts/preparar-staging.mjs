// Prepara o STAGING (só staging) com a chave secreta do Supabase digitada aqui, sem aparecer na tela nem no chat:
//   1. confere se a migração de arbitragem já foi aplicada;
//   2. cria (ou atualiza) as contas de teste de .env.staging-test (hoje 20), já confirmadas;
//   3. cadastra a chave como secret SUPABASE_SECRET_KEY do Worker de staging (wrangler).
//
// Rodar no PowerShell, na raiz do projeto:
//   node --env-file=.env.staging-test apps/server/scripts/preparar-staging.mjs
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const { SUPABASE_URL: sb, TEST_USERS, PSICOSE_SERVER_URL } = process.env;
const die = (m) => { console.error("\nFALHOU:", m); process.exit(1); };
if (!sb || !TEST_USERS || !PSICOSE_SERVER_URL?.includes("staging")) die("rode com --env-file=.env.staging-test (staging)");

function askHidden(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    if (!stdin.isTTY) die("rode num terminal (PowerShell), não pelo chat");
    stdin.setRawMode(true);
    stdin.resume();
    let v = "";
    stdin.on("data", function on(buf) {
      for (const ch of buf.toString("utf8")) {
        if (ch === "\r" || ch === "\n") { stdin.setRawMode(false); stdin.pause(); stdin.off("data", on); process.stdout.write("\n"); return resolve(v.trim()); }
        if (ch === "\u0003") process.exit(1); // Ctrl+C
        v = ch === "\b" || ch === "\u007f" ? v.slice(0, -1) : v + ch;
      }
    });
  });
}

const key = await askHidden("Cole a Secret key do Supabase de STAGING (sb_secret_...) e tecle Enter: ");
if (!key.startsWith("sb_secret_")) die("a chave precisa começar com sb_secret_");
const h = { apikey: key, "content-type": "application/json" };

// 1. Migração
const mig = await fetch(`${sb}/rest/v1/match_decisions?select=match_id&limit=1`, { headers: h });
if (mig.status === 401 || mig.status === 403) die("chave recusada pelo Supabase");
console.log(mig.ok ? "ok   migração de arbitragem aplicada" : "AVISO: tabela match_decisions não encontrada — rode a migração no SQL Editor");

// 2. Contas de teste (idempotente)
const list = await (await fetch(`${sb}/auth/v1/admin/users?per_page=1000`, { headers: h })).json();
const save = (email, password) => {
  const found = list.users?.find((x) => x.email === email);
  return found
    ? fetch(`${sb}/auth/v1/admin/users/${found.id}`, { method: "PUT", headers: h, body: JSON.stringify({ password, email_confirm: true }) })
    : fetch(`${sb}/auth/v1/admin/users`, { method: "POST", headers: h, body: JSON.stringify({ email, password, email_confirm: true }) });
};
// Senha pedida pelo proprietário: 12345; se o Supabase exigir 6 caracteres, 123456 em todas.
let fallback = null;
for (const u of TEST_USERS.split(",")) {
  const i = u.indexOf(":"), email = u.slice(0, i);
  let password = fallback ?? u.slice(i + 1);
  let r = await save(email, password);
  if (!r.ok && r.status === 422 && password === "12345") {
    console.log("     o Supabase exige ao menos 6 caracteres: usando 123456 em todas as contas");
    fallback = password = "123456";
    r = await save(email, password);
  }
  if (!r.ok) die(`${email}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  console.log(`ok   ${email} com a senha ${password}, confirmada`);
}
if (fallback) {
  const { readFileSync, writeFileSync } = await import("node:fs");
  const f = new URL("../../../.env.staging-test", import.meta.url);
  writeFileSync(f, readFileSync(f, "utf8").replaceAll(":12345,", `:${fallback},`).replace(/:12345$/m, `:${fallback}`));
}

if (process.argv.includes("--so-contas")) { console.log("\nPronto. Volte ao Claude Code e diga: concluído."); process.exit(0); }

// 3. Secret do Worker de staging (o valor vai pelo stdin, nunca pela linha de comando)
const cwd = fileURLToPath(new URL("..", import.meta.url));
const w = spawnSync("npx wrangler secret put SUPABASE_SECRET_KEY --env staging", { cwd, input: key + "\n", shell: true, stdio: ["pipe", "inherit", "inherit"] });
if (w.status !== 0) die("wrangler secret put falhou (veja acima)");
console.log("ok   SUPABASE_SECRET_KEY cadastrada no Worker de staging\n\nPronto. Volte ao Claude Code e diga: concluído.");
