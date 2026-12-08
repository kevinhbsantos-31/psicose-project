// Teste REAL de sincronização site ↔ app no staging: as duas interfaces usam o mesmo Supabase e o mesmo cliente
// (supabase-js). Duas sessões da MESMA conta (uma faz o papel do site, outra do app) e uma segunda conta (isolamento).
// Não concede itens nem altera regras. Deixa a conta 1 com aparência "m1" e sem skin equipada.
//
//   node --env-file=.env.staging-test apps/server/scripts/sincronia-staging.mjs
import { createClient } from "@supabase/supabase-js";

const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key, TEST_USERS, PSICOSE_SERVER_URL: server } = process.env;
if (!url || !key || !TEST_USERS) throw new Error("faltam variáveis no .env.staging-test");
if (server && !server.includes("staging")) throw new Error("recusado: não é o staging");
const [u1, u2] = TEST_USERS.split(",").map((u) => { const i = u.indexOf(":"); return { email: u.slice(0, i), password: u.slice(i + 1) }; });

let falhas = 0;
const check = (ok, nome, extra = "") => { console.log(ok ? "ok   " : "FALHA", nome, extra); if (!ok) falhas++; };
const cliente = async ({ email, password }) => {
  const c = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`login: ${error.message}`);
  return { c, id: data.user.id };
};

const site = await cliente(u1);
const app = await cliente(u1);
const outro = await cliente(u2);
check(site.id === app.id, "1. mesma conta no site e no app (mesmo id)");

// 2. Aparência: cria/atualiza pelo "site", lê pelo "app".
const atual = await site.c.from("perfil_visual").select("aparencia").maybeSingle();
check(!atual.error, "tabela perfil_visual acessível", atual.error?.message ?? "");
const alvo = atual.data?.aparencia === "m1" ? "m2" : "m1";
const grava = atual.data
  ? await site.c.from("perfil_visual").update({ aparencia: alvo, skin_equipada: null }).eq("user_id", site.id).select("user_id")
  : await site.c.from("perfil_visual").insert({ user_id: site.id, aparencia: alvo }).select("user_id");
check(!grava.error && grava.data?.length === 1, "2a. site grava a aparência", grava.error?.message ?? "");
const lida = await app.c.from("perfil_visual").select("aparencia").maybeSingle();
check(lida.data?.aparencia === alvo, "2b. app lê a mesma aparência");
// 2c. Sentido inverso: o app altera, o site vê.
const volta = alvo === "m1" ? "m2" : "m1";
await app.c.from("perfil_visual").update({ aparencia: volta }).eq("user_id", app.id);
check((await site.c.from("perfil_visual").select("aparencia").maybeSingle()).data?.aparencia === volta, "2c. app altera, site vê");
await site.c.from("perfil_visual").update({ aparencia: "m1" }).eq("user_id", site.id);

// 3. Manipulação pelo cliente: tudo deve ser recusado pelo banco.
const troca = await app.c.from("perfil_visual").update({ aparencia: "f1" }).eq("user_id", app.id).select("user_id");
check(!!troca.error, "3a. troca de tipo (m→f) recusada", troca.error?.message ?? "ACEITOU");
const skin = await app.c.from("perfil_visual").update({ skin_equipada: "skin-que-nao-possui" }).eq("user_id", app.id).select("user_id");
check(!!skin.error || !skin.data?.length, "3b. equipar skin que não possui recusado");
const item = await app.c.from("inventario").insert({ user_id: app.id, tipo: "skin", item_id: "gratis", origem: "compra" });
check(!!item.error, "3c. cliente não concede item a si mesmo", item.error?.code ?? "ACEITOU");
const id = await app.c.from("perfil_visual").update({ user_id: outro.id }).eq("user_id", app.id).select("user_id");
check(!!id.error || !id.data?.length, "3d. cliente não troca o dono do perfil");
const arb = await app.c.from("match_decisions").select("*").limit(1);
check(!!arb.error, "3e. jogador não lê decisões de arbitragem", arb.error?.code ?? "LEU");

// 4. Isolamento: a outra conta não vê nem altera o perfil da conta 1.
const ver = await outro.c.from("perfil_visual").select("user_id").eq("user_id", site.id);
check(!ver.error && ver.data.length === 0, "4a. outra conta não lê o perfil alheio");
const mexe = await outro.c.from("perfil_visual").update({ aparencia: "m4" }).eq("user_id", site.id).select("user_id");
check(!mexe.data?.length, "4b. outra conta não altera o perfil alheio");
const inv = await outro.c.from("inventario").select("user_id").eq("user_id", site.id);
check(!inv.error && inv.data.length === 0, "4c. outra conta não lê o inventário alheio");

// 5. Operação duplicada: segunda criação do perfil recusada (chave primária), sem duplicar linha.
const dup = await site.c.from("perfil_visual").insert({ user_id: site.id, aparencia: "m1" });
check(!!dup.error, "5. perfil não duplica", dup.error?.code ?? "DUPLICOU");

console.log(falhas ? `\n${falhas} falha(s)` : "\ntodos os testes passaram");
process.exit(falhas ? 1 : 0);
