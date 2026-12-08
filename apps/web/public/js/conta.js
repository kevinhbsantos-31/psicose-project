// Conta real do site: as MESMAS contas do app (Supabase Auth do PSICOSE, D-47: e-mail e senha, código só no cadastro
// e na recuperação). Aparência, skin equipada e skins vêm do banco (perfil_visual e inventario), os mesmos dados que o app
// e o servidor da partida leem. Compras continuam em demonstração até o pagamento real (PT-09): o navegador nunca concede itens.
import { CONFIG } from "./config.js";

const LOOK_IDS = ["m1", "m2", "m3", "m4", "f1", "f2", "f3", "f4"];
const sb = window.supabase?.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "psicose.sessao" },
});

/** Usuário logado (ou null). `admin` vem do app_metadata, que só o servidor/painel do Supabase grava. */
export let sessao = null;
/** estado: "carregando" | "ok" | "inativo" (tabelas ausentes) | "erro" */
export let visual = { estado: "carregando", aparencia: null, skinEquipada: null, skins: [] };

const msg = (e) => {
  const m = e?.message ?? String(e);
  if (/invalid login/i.test(m)) return "E-mail ou senha incorretos.";
  if (/not confirmed/i.test(m)) return "Confirme o cadastro com o código enviado ao seu e-mail.";
  if (/expired|invalid.*(otp|token)/i.test(m)) return "Código inválido ou vencido. Peça outro.";
  if (/already registered/i.test(m)) return "Este e-mail já tem conta. Entre ou recupere o acesso.";
  if (/password.*(6|characters)/i.test(m)) return "A senha precisa ter pelo menos 6 caracteres.";
  if (/rate limit|too many/i.test(m)) return "Muitas tentativas. Aguarde alguns minutos.";
  return "Não foi possível concluir. Verifique a conexão e tente de novo.";
};
/** Executa uma chamada do Supabase Auth e devolve null (ok) ou a mensagem de erro em português. */
async function chamar(fn) {
  if (!sb) return "O login não carregou. Recarregue a página.";
  try {
    const { error } = await fn();
    return error ? msg(error) : null;
  } catch (e) {
    return msg(e);
  }
}

function aplicar(s) {
  const u = s?.user;
  sessao = u ? { id: u.id, email: u.email, nome: u.user_metadata?.nome ?? null, aparenciaCadastro: u.user_metadata?.aparencia ?? null, admin: u.app_metadata?.role === "admin" } : null;
}

async function carregarVisual() {
  if (!sessao) return (visual = { estado: "inativo", aparencia: null, skinEquipada: null, skins: [] });
  const [perfil, inv] = await Promise.all([
    sb.from("perfil_visual").select("aparencia, skin_equipada").maybeSingle(),
    sb.from("inventario").select("item_id").eq("tipo", "skin").order("obtido_em"),
  ]);
  const err = perfil.error ?? inv.error;
  if (err) return (visual = { estado: err.code === "PGRST205" || err.code === "42P01" ? "inativo" : "erro", aparencia: null, skinEquipada: null, skins: [] });
  // Conta criada no site e confirmada agora (ou em outro aparelho): grava a aparência escolhida no cadastro.
  if (!perfil.data && LOOK_IDS.includes(sessao.aparenciaCadastro)) {
    const { error } = await sb.from("perfil_visual").insert({ user_id: sessao.id, aparencia: sessao.aparenciaCadastro });
    if (!error) perfil.data = { aparencia: sessao.aparenciaCadastro, skin_equipada: null };
  }
  visual = { estado: "ok", aparencia: perfil.data?.aparencia ?? null, skinEquipada: perfil.data?.skin_equipada ?? null, skins: (inv.data ?? []).map((r) => r.item_id) };
}

/** Lê a sessão salva antes do primeiro desenho e avisa `mudou` quando ela ou os dados da conta mudarem. */
export async function iniciarConta(mudou) {
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  aplicar(data.session);
  let ultimo = sessao?.id;
  sb.auth.onAuthStateChange((_evento, s) => {
    aplicar(s);
    if (sessao?.id === ultimo) return; // renovação de token: nada muda na tela
    ultimo = sessao?.id;
    carregarVisual().catch(() => (visual.estado = "erro")).finally(mudou);
    mudou();
  });
  carregarVisual().catch(() => (visual.estado = "erro")).finally(mudou);
  // O jogador pode ter equipado uma skin no app enquanto a aba estava aberta.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && sessao) carregarVisual().then(mudou, () => undefined); });
}

export const entrar = (email, password) => chamar(() => sb.auth.signInWithPassword({ email, password }));
export const cadastrar = (email, password, nome, aparencia) =>
  chamar(() => sb.auth.signUp({ email, password, options: { data: { nome, aparencia } } }));
export const confirmarCadastro = (email, token) => chamar(() => sb.auth.verifyOtp({ email, token, type: "signup" }));
export const pedirRecuperacao = (email) => chamar(() => sb.auth.resetPasswordForEmail(email));
/** Recuperação por código (o modelo de e-mail "Reset Password" do Supabase precisa enviar {{ .Token }}). */
export async function redefinirSenha(email, token, password) {
  return (await chamar(() => sb.auth.verifyOtp({ email, token, type: "recovery" }))) ?? chamar(() => sb.auth.updateUser({ password }));
}
export const sair = () => chamar(() => sb.auth.signOut());

/** Primeira escolha (conta criada no app) ou troca dentro do mesmo tipo; o banco recusa troca de tipo (gatilho). */
export async function salvarAparencia(aparencia) {
  if (!sessao || !LOOK_IDS.includes(aparencia)) return "Aparência inválida.";
  const q = visual.aparencia
    ? sb.from("perfil_visual").update({ aparencia }).eq("user_id", sessao.id).select("user_id")
    : sb.from("perfil_visual").insert({ user_id: sessao.id, aparencia }).select("user_id");
  const { data, error } = await q;
  if (error || !data?.length) return visual.estado === "inativo" ? "A conta ainda não está ligada ao banco de personagens." : "Não foi possível salvar a aparência.";
  visual.aparencia = aparencia;
  return null;
}
