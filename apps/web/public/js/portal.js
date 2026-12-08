// Áreas da expansão do portal: som, rodapé institucional, conta, loja (Monstros/Guias), rankings e módulos do painel.
// Conta real (conta.js: mesmas contas do app). shortcut: compras, Monstros desbloqueados e documentos ainda ficam no
// localStorage deste navegador (demonstração, ligados ao id da conta); passar para o banco junto com o pagamento real (PT-09).
import { db, esc, money, monsterArt, navigate, rerender, toast } from "./app.js";
import { affiliateActions, affiliateForms, affiliateInputs, affiliatePage as affiliateAreaPage, attachReferral, couponsAdmin, onAffiliateApproved, payoutsAdmin, referralPage } from "./afiliados.js";
import { ARCHIVE_COLLECTIONS, ARCHIVE_DOCS, DIFFICULTY, DOC_TYPES, OLD_LADDERS, PENDING_NOTE, ROMAN, chapterPrice } from "./arquivo.js";
import { INFECCAO_GERAL, MANUAIS, MONSTER_ART } from "./manuais.js";
import { CONFIG } from "./config.js";
import { cadastrar, confirmarCadastro, entrar, pedirRecuperacao, redefinirSenha, sair, sessao, visual } from "./conta.js";
import { closeDialog, DEMO, imageField, imagemSegura, nextId, openDialog, refresh } from "./admin.js";

const S = () => db.get();
const DEMO_NOTE = `<span class="demo">DEMONSTRAÇÃO</span>`;

/* ============ Dados iniciais (mesclados em seed() do app.js) ============ */
// Documentos à venda e coleções. Coleção com all=true inclui todos os documentos, atuais e futuros.
const docPrice = 7.7; // capítulo I do nível 1 (D-70)
// Critérios PROPOSTOS (aguardam aprovação: PGD-11). Só usam eventos que o servidor já registra.
const RANKING_CATS = [
  { id: "melhor-monstro", name: "Melhor Monstro", criterion: "Taxa de vitória jogando como Monstro (vitórias ÷ partidas como Monstro).", tie: "Mais vitórias como Monstro.", min: 5 },
  { id: "melhor-detetive", name: "Melhor Detetive", criterion: "Pontos de detecção: +3 por disparo seu que eliminou o Monstro, +1 por autorizar um disparo que eliminou o Monstro, −2 por disparo seu que eliminou um Inocente.", tie: "Menos disparos em Inocentes.", min: 5 },
  { id: "monstros-eliminados", name: "Monstros identificados e eliminados", criterion: "Total de Monstros eliminados por disparos feitos pelo jogador. A identificação só conta quando termina em eliminação: o jogo não registra acusações formais.", tie: "Menos partidas jogadas.", min: 1 },
  { id: "inocente", name: "Melhor desempenho como Inocente", criterion: "Taxa de vitória jogando como Inocente (vitórias ÷ partidas como Inocente).", tie: "Mais vitórias como Inocente.", min: 5 },
  { id: "desempenho-monstro", name: "Melhor desempenho como Monstro", criterion: "Média de infecções válidas por partida como Monstro.", tie: "Taxa de vitória como Monstro.", min: 5 },
];
const PROVISIONAL = (what) => `Texto provisório. ${what} oficiais ainda não foram redigidos e dependem de revisão jurídica do proprietário antes da publicação.`;
export function seedExtra() {
  return {
    store: [], // por Monstro: { monsterId, monsterPrice, available }; criado sob demanda
    documents: ARCHIVE_DOCS.map((d) => ({ ...d, visible: true })),
    collections: ARCHIVE_COLLECTIONS.map((c) => ({ ...c, docIds: [...c.docIds] })),
    partners: [],
    affiliates: [],
    rankingCats: RANKING_CATS.map((c) => ({ ...c, visible: true })),
    profile: null, // sessão de demonstração: { name, avatar, joined, unlocked: [], docs: [], preferred: "random" } — sem e-mail nem senha
    content: {
      studio: "PSICOSE é um projeto independente em desenvolvimento. O primeiro beta é privado, para Android, com grupos de 4 jogadores.",
      affiliate: "Criadores de conteúdo e comunidades podem se candidatar ao programa de afiliados. Quem for aprovado recebe um link próprio e ganha 50% do valor líquido de cada compra feita pelas pessoas que indicou, para sempre. Os pagamentos são feitos aos sábados. Afiliados podem criar campanhas e pedir cupons de desconto, que o PSICOSE aprova.",
      terms: PROVISIONAL("Os termos de uso"),
      privacy: PROVISIONAL("A política de privacidade e as regras de tratamento de dados"),
    },
    settings: { rankingDemo: true },
  };
}
const X = () => S().content;
const SX = () => S().settings;
function storeOf(m) {
  let e = S().store.find((x) => x.monsterId === m.id);
  if (!e) {
    e = { monsterId: m.id, monsterPrice: 9.9, available: true };
    S().store.push(e);
  }
  return e;
}
const pubMonsters = () => S().monsters.filter((m) => m.published);
export function me() {
  if (!sessao) return null;
  let p = S().profile;
  if (p && !p.uid) p.uid = sessao.id; // perfil de demonstração anterior ao login real: fica com a primeira conta que entrar
  if (!p || p.uid !== sessao.id) {
    p = S().profile = { uid: sessao.id, name: sessao.nome || "Jogador", avatar: 0, joined: Date.now(), unlocked: [], docs: [], preferred: "random" };
    attachReferral(p);
    db.save();
  }
  // Fonte da verdade: banco (o mesmo que o app e o servidor da partida leem).
  if (visual.estado === "ok") Object.assign(p, { aparencia: visual.aparencia, skins: visual.skins, skinEquipada: visual.skinEquipada });
  {
    // Migração: guias comprados (versão anterior) viram os documentos do mesmo Monstro.
    p.docs ??= S().documents.filter((d) => (p.guides ?? []).includes(d.monsterId)).map((d) => d.id);
    p.unlocked ??= [];
    p.preferred ??= "random";
  }
  return p;
}
// Migração (D-69): o Arquivo antigo tinha 1 documento por Monstro (ids 1 a 10); quem tinha comprado ganha o capítulo I.
let archiveChecked = false;
function archive() {
  if (!archiveChecked) {
    archiveChecked = true;
    const st = S();
    if (!st.documents.some((d) => d.chapter)) {
      st.documents = ARCHIVE_DOCS.map((d) => ({ ...d, visible: true }));
      if (st.profile?.docs) st.profile.docs = st.profile.docs.map((id) => (id <= 10 ? id * 100 + 1 : id));
      db.save();
    }
    // Preços por dificuldade (D-70): só troca os que ainda estão numa escada antiga (preço editado no painel é mantido).
    let changed = false;
    for (const d of st.documents) {
      if (d.chapter && OLD_LADDERS.some((l) => l[d.chapter - 1] === d.price)) {
        const np = chapterPrice(DIFFICULTY[d.monsterId] ?? 1, d.chapter);
        if (np !== d.price) { d.price = np; changed = true; }
        d.difficulty = DIFFICULTY[d.monsterId];
      }
    }
    // Coleções (D-70): a antiga "Arquivo completo" (R$ 34,90) vira o Codex; entram os livros completos. Coleções criadas no painel ficam.
    if (!st.collections.some((c) => c.codex)) {
      st.collections = [...ARCHIVE_COLLECTIONS.map((c) => ({ ...c, docIds: [...c.docIds] })), ...st.collections.filter((c) => c.id !== 1 && !(c.id > 100 && c.id <= 110))];
      changed = true;
    }
    if (changed) db.save();
  }
  return S().documents;
}
const visDocs = () => archive().filter((d) => d.visible);
const chapterLabel = (d) => (d.chapter ? `Capítulo ${ROMAN[d.chapter - 1] ?? d.chapter} · ` : "");
const docsOf = (c) => (c.all ? visDocs() : visDocs().filter((d) => c.docIds.includes(d.id)));
const fullPrice = (c) => Math.round(docsOf(c).reduce((t, d) => t + d.price, 0) * 100) / 100;
const monsterOf = (d) => S().monsters.find((m) => m.id === d.monsterId);
const owns = (d) => !!me()?.docs.includes(d.id);
const docCard = (d) => `<a class="doc-card scrap-${esc(d.type)}${owns(d) ? " owned" : ""}" href="/arquivo/${d.id}" data-link>
  <span class="doc-kicker">${chapterLabel(d)}${esc(DOC_TYPES[d.type] ?? d.type)}</span><h3>${esc(d.title)}</h3>
  <p class="small doc-card-sub">${esc(d.book ?? monsterOf(d)?.name ?? "")}</p>
  <div class="small">${owns(d) ? '<span class="tag ok">Na sua biblioteca</span>' : money(d.price)}</div></a>`;

/* ============ Trilha ambiente (D-62: faixas de suspense trocadas aleatoriamente em tempos aleatórios) ============ */
const SOUND_KEY = "psicose.som";
let snd = { on: false, volume: 0.3 };
try { snd = { ...snd, ...JSON.parse(localStorage.getItem(SOUND_KEY) || "{}") }; } catch {}
// shortcut: 6 faixas (as do app); a D-62 pede ao menos 7 — basta acrescentar o arquivo aqui quando chegar.
const TRACKS = [1, 2, 3, 4, 5, 6].map((n) => `audio/trilha_${n}.m4a`);
const SWITCH_MS = [60_000, 180_000]; // cada faixa toca entre 1 e 3 minutos antes de trocar
const FADE_MS = 2500;
let audio, track = -1, switchTimer, fadeTimer;
/** Sorteia uma faixa diferente da atual. */
export const pickTrack = (count, current, rnd = Math.random) => {
  const i = Math.floor(rnd() * (current < 0 ? count : count - 1));
  return current >= 0 && i >= current ? i + 1 : i;
};
const nextSrc = () => TRACKS[(track = pickTrack(TRACKS.length, track))];
const player = () => {
  if (!audio) {
    audio = new Audio(nextSrc());
    audio.loop = true;
    audio.volume = snd.volume;
  }
  return audio;
};
function fade(to, done) {
  clearInterval(fadeTimer);
  const from = audio.volume, t0 = performance.now();
  fadeTimer = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / FADE_MS);
    audio.volume = from + (to - from) * k;
    if (k === 1) { clearInterval(fadeTimer); done?.(); }
  }, 50);
}
function scheduleSwitch() {
  clearTimeout(switchTimer);
  switchTimer = setTimeout(() => {
    if (!snd.on || !audio || audio.paused) return;
    fade(0, () => {
      audio.src = nextSrc();
      audio.play().catch(() => {});
      fade(snd.volume, scheduleSwitch);
    });
  }, SWITCH_MS[0] + Math.random() * (SWITCH_MS[1] - SWITCH_MS[0]));
}
const saveSnd = () => { try { localStorage.setItem(SOUND_KEY, JSON.stringify(snd)); } catch {} };
const play = () => {
  if (!snd.on) return;
  player().play().catch(() => {});
  scheduleSwitch();
};
const stop = () => { clearTimeout(switchTimer); clearInterval(fadeTimer); audio?.pause(); if (audio) audio.volume = snd.volume; };
// Nunca toca sozinha: só após um clique/tecla do usuário (mesmo que ele tenha deixado o som ligado na visita anterior).
["pointerdown", "keydown"].forEach((t) => document.addEventListener(t, play, { once: true }));
document.addEventListener("visibilitychange", () => (document.hidden ? stop() : play()));
export const soundControl = () => `<div class="sound">
  <button class="sound-btn" data-action="sound" aria-pressed="${snd.on}" title="Trilha ambiente">${snd.on ? "♪ Som ligado" : "♪ Som desligado"}</button>
  <input type="range" min="0" max="1" step="0.05" value="${snd.volume}" data-input="volume" aria-label="Volume da trilha ambiente"></div>`;

/* ============ Avatares (gerados, sem imagens externas) ============ */
const TONES = ["#3d2d20", "#2a1f16", "#64492f", "#4a2020", "#2f2a24", "#5a4634"];
export const avatar = (i = 0, size = 44) => `<svg class="avatar" width="${size}" height="${size}" viewBox="0 0 40 40" role="img" aria-label="Avatar ${i + 1}">
  <rect width="40" height="40" rx="20" fill="${TONES[i % TONES.length]}"/><ellipse cx="20" cy="16" rx="6" ry="7.5" fill="#120d09"/>
  <path d="M8 40C9 29 14 25 20 25S31 29 32 40Z" fill="#120d09"/><circle cx="${17 + (i % 3)}" cy="16" r=".9" fill="#ebe0cb"/><circle cx="${23 - (i % 2)}" cy="16" r=".9" fill="#ebe0cb"/></svg>`;

/* ============ Rodapé institucional ============ */
// Assinatura Kreative Vision — logotipo e link são cópias exatas dos arquivos oficiais (não editar).
export const KREATIVE_INSTAGRAM = "https://www.instagram.com/kreative_vision?vrfl=MWtocmEzemphMDl2dg==";
const kreativeSignature = () => `<a class="kreative" href="${KREATIVE_INSTAGRAM}" target="_blank" rel="noopener noreferrer">
  <img src="/img/kreative-logo.jpeg" alt="Kreative Vision" width="32" height="32" loading="lazy"><span>Este site foi criado pela equipe Kreative Vision. Todos os direitos reservados.</span></a>`;

export function footer() {
  const s = S().settings;
  const partners = S().partners.filter((p) => p.visible);
  return `<footer class="site-footer"><div class="wrap footer-grid">
    <div><a class="brand" href="/" data-link>${esc(s.siteName)}</a><p class="small muted">${esc(X().studio)}</p></div>
    <nav aria-label="Institucional"><h4>Institucional</h4>
      <a href="/sobre" data-link>Sobre o PSICOSE</a><a href="/afiliados" data-link>Seja um afiliado</a><a href="/afiliado" data-link>Área do afiliado</a><a href="/parceiros" data-link>Parceiros</a>
      <a href="/contato" data-link>Contato</a><a href="/termos" data-link>Termos de uso</a><a href="/privacidade" data-link>Política de privacidade</a></nav>
    <div><h4>Parceiros</h4>${
      partners.length
        ? `<div class="partner-logos">${partners.map((p) => `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" title="${esc(p.name)}">${p.logo ? `<img src="${esc(p.logo)}" alt="${esc(p.name)}">` : esc(p.name)}</a>`).join("")}</div>`
        : `<p class="small muted">Nenhum parceiro publicado.</p>`
    }</div>
  </div><div class="wrap footer-base"><span>© ${new Date().getFullYear()} ${esc(s.siteName)} · Prévia do portal. Conteúdo provisório.</span><a href="/admin" data-link>Painel (prévia)</a></div><div class="wrap kreative-row">${kreativeSignature()}</div></footer>`;
}

/* ============ Páginas institucionais ============ */
// Painel (/painel): as páginas reaproveitadas devolvem só o conteúdo, sem a moldura da página pública.
let bare = false;
export function panelView(fn) { bare = true; try { return fn(); } finally { bare = false; } }
const page = (kicker, title, body) => bare ? body : `<section class="section"><div class="wrap"><p class="kicker">${kicker}</p><h1>${title}</h1>${body}</div></section>`;
const textBlock = (t) => `<div class="paper" style="max-width:48rem">${esc(t).split(/\n+/).map((p) => `<p>${p}</p>`).join("")}</div>`;

function partnersPage() {
  const list = S().partners.filter((p) => p.visible);
  return page("Rede", "Parceiros", list.length
    ? `<div class="grid" style="margin-top:20px">${list.map((p) => `<div class="card">
        ${p.logo ? `<div class="partner-logo"><img src="${esc(p.logo)}" alt="Logotipo de ${esc(p.name)}"></div>` : ""}
        <h3>${esc(p.name)}</h3><p class="muted small">${esc(p.description)}</p>
        <a class="btn ghost small" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Visitar ↗</a></div>`).join("")}</div>`
    : `<p class="muted">Nenhum parceiro publicado ainda.</p>`);
}
function affiliatePage() {
  return page("Programa", "Seja um afiliado", `${textBlock(X().affiliate)}
    <form data-form="affiliate" class="card form-grid" style="max-width:48rem;margin-top:20px">
      <p class="notice" style="grid-column:1/-1;margin:0">${DEMO_NOTE} O pedido fica só neste navegador e não é enviado a ninguém. Não insira dados reais.</p>
      <div><label for="a-name">Nome ou canal</label><input id="a-name" name="name" required maxlength="80"></div>
      <div><label for="a-url">Link do canal (https://)</label><input id="a-url" name="url" type="url" required maxlength="200" placeholder="https://"></div>
      <div style="grid-column:1/-1"><label for="a-about">Sobre o seu público</label><textarea id="a-about" name="about" maxlength="600"></textarea></div>
      <div style="grid-column:1/-1"><button class="btn">Enviar candidatura</button></div>
    </form>`);
}
function contactPage() {
  const mail = S().settings.contactEmail;
  return page("Fale com a gente", "Contato", mail
    ? `<p>Escreva para <a href="mailto:${esc(mail)}">${esc(mail)}</a>.</p>`
    : `<p class="muted">O canal oficial de contato ainda não foi definido. Ele pode ser configurado no painel (Configurações).</p>`);
}

/* ============ Conta (fluxo D-24, demonstração) ============ */
let authStep = null; // { mode, name }
function accountPage(mode = "entrar") {
  if (me() && mode !== "recuperar") return profilePage();
  const tabs = [["entrar", "Entrar", "/conta"], ["cadastro", "Criar conta", "/conta/cadastro"], ["recuperar", "Recuperar acesso", "/conta/recuperar"]];
  const head = {
    entrar: ["Bem-vindo de volta.", "Use o mesmo e-mail e senha do aplicativo."],
    cadastro: ["Se tem coragem, atravesse a porta.", "Seu lugar neste mundo está esperando."],
    recuperar: ["Perdeu o caminho de volta?", "Vamos enviar um código de 6 dígitos para o seu e-mail. Com ele você cria uma senha nova."],
  }[mode];
  const step = authStep?.mode === mode;
  return `<section class="section"><div class="wrap auth">
    <div class="tabs" role="tablist" aria-label="Acesso">${tabs.map(([id, l, href]) => `<a role="tab" href="${href}" data-link aria-selected="${id === mode}">${l}</a>`).join("")}</div>
    <div class="card auth-card">
      <h1 class="auth-title">${head[0]}</h1><p>${head[1]}</p>
      ${step
        ? `<form data-form="${mode === "recuperar" ? "reset" : "otp"}" class="stack"><p class="small">Código enviado para <b>${esc(authStep.email)}</b>.</p><label for="otp">Código recebido</label>
            <input id="otp" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required placeholder="000000">
            ${mode === "recuperar" ? `<label for="au-new">Nova senha</label><input id="au-new" name="password" type="password" minlength="6" maxlength="72" required autocomplete="new-password">` : ""}
            <button class="btn">${mode === "recuperar" ? "Salvar nova senha" : "Confirmar código"}</button><button type="button" class="btn ghost" data-action="auth-back">Usar outro e-mail</button></form>`
        : `<form data-form="auth" data-mode="${mode}" class="stack">
            ${mode === "cadastro" ? `<label for="au-name">Como quer ser chamado</label><input id="au-name" name="name" required maxlength="24" autocomplete="nickname">` : ""}
            ${mode === "cadastro" ? `<fieldset class="look-sx"><legend>Seu personagem</legend>
              <label class="check"><input type="radio" name="sexo" value="m" required> Masculino</label><label class="check"><input type="radio" name="sexo" value="f" required> Feminino</label>
              <div class="look-pick look-m">${lookOpts("m")}</div><div class="look-pick look-f">${lookOpts("f")}</div>
              <p class="muted small">Só a aparência do personagem no jogo; não é um dado seu.</p></fieldset>` : ""}
            <label for="au-mail">E-mail</label><input id="au-mail" name="email" type="email" required maxlength="120" autocomplete="email">
            ${mode !== "recuperar" ? `<label for="au-pass">Senha</label><input id="au-pass" name="password" type="password" minlength="6" maxlength="72" required autocomplete="${mode === "cadastro" ? "new-password" : "current-password"}">` : ""}
            ${mode === "cadastro" ? `<label class="check"><input type="checkbox" name="terms" required> Li os <a href="/termos" data-link>Termos de uso</a> e a <a href="/privacidade" data-link>Política de privacidade</a>.</label>` : ""}
            <button class="btn">${{ entrar: "Entrar", cadastro: "Atravessar a porta", recuperar: "Enviar código" }[mode]}</button></form>`}
    </div>
    <p class="notice small">A mesma conta vale no site e no aplicativo. ${DEMO_NOTE} Compras e desbloqueios do site ainda são demonstração: nada é cobrado.</p>
  </div></section>`;
}
const PROFILE_TABS = [["/perfil", "Ficha"], ["/perfil/monstros", "Meus Monstros"], ["/perfil/biblioteca", "Biblioteca"]];
function profileShell(path, body) {
  const p = me();
  if (!p) return accountPage();
  if (bare) return body;
  return `<section class="section"><div class="wrap">
    <p class="kicker">Ficha do jogador ${DEMO_NOTE}</p>
    <div class="row profile-head">${avatar(p.avatar, 84)}<div><h1 style="margin:0">${esc(p.name)}</h1><p class="muted small" style="margin:4px 0 0">No arquivo desde ${new Date(p.joined).toLocaleDateString("pt-BR")}</p></div>
      <button class="btn ghost small" data-action="signout" style="margin-left:auto">Sair</button></div>
    <div class="tabs" role="tablist" aria-label="Perfil">${PROFILE_TABS.map(([h, l]) => `<a role="tab" href="${h}" data-link aria-selected="${h === path}">${l}</a>`).join("")}</div>
    ${body}</div></section>`;
}
export const profileAvatar = () => `<h2>Avatar</h2><div class="row avatar-pick">${TONES.map((_, i) => `<button class="avatar-opt" data-action="avatar" data-id="${i}" aria-pressed="${i === me().avatar}" aria-label="Escolher avatar ${i + 1}">${avatar(i, 48)}</button>`).join("")}</div>`;
// Contador público do servidor de partidas (staging até existir produção, PT-10).
const GAME_SERVER = CONFIG.gameServer;
function loadLiveStats() {
  const el = document.getElementById("live-stats");
  if (!el) return;
  fetch(`${GAME_SERVER}/stats`).then((r) => r.json())
    .then((s) => { el.textContent = `Agora: ${s.online} online · ${s.playing} jogando`; })
    .catch(() => { el.textContent = "Contador indisponível no momento."; });
}
export function profileStats() {
  setTimeout(loadLiveStats); // a view é HTML em texto: busca depois de entrar na página
  const st = [["Partidas", 0], ["Vitórias", 0], ["Como Monstro", 0], ["Como Inocente", 0], ["Monstros eliminados", 0], ["Infecções válidas", 0]];
  return `<h2>Estatísticas</h2><p id="live-stats" class="muted" aria-live="polite">Agora: carregando…</p><div class="kpis">${st.map(([l, v]) => `<div class="card kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("")}</div>
    <p class="muted small">Sem partidas registradas. O histórico entre partidas ainda não é salvo (D-30: o banco entra quando houver histórico).</p>`;
}
export const profileAchievements = () => `<div class="panel-grid">
      <div><h3>Conquistas</h3><p class="muted small">As conquistas ainda não foram definidas (responsável: Agente 5, Economia e Progressão).</p></div>
      <div><h3>Histórico de partidas</h3><p class="muted small">Nenhuma partida registrada.</p></div>
    </div>`;
export function profilePage() {
  if (!me()) return accountPage();
  return profileShell("/perfil", profileAvatar() + profileStats() + profileAchievements());
}
const art = (m) => (MONSTER_ART[m.id] ? `<img src="${MONSTER_ART[m.id]}" alt="${esc(m.name)}" loading="lazy" decoding="async">` : monsterArt(m));
export function myMonstersPage() {
  const p = me();
  if (!p) return accountPage();
  const pref = p.preferred === "random" ? null : S().monsters.find((m) => m.id === p.preferred);
  return profileShell("/perfil/monstros", `
    <div class="card bundle"><div><span class="tag">Monstro preferido</span><h3 style="margin:8px 0 4px">${pref ? esc(pref.name) : "Aleatório"}</h3>
      <p class="muted small" style="margin:0">${pref ? "Usado se você for sorteado como Monstro." : "Um Monstro sorteado entre todos. Bônus de XP do modo aleatório: a definir (Agente 5)."}</p></div>
      ${pref ? '<button class="btn small" data-action="prefer" data-id="random">Voltar ao aleatório</button>' : ""}</div>
    <p class="notice small">A preferência <b>não muda a chance</b> de você ser sorteado como Monstro: só define o personagem, caso receba esse papel. Qualquer Monstro pode ser sorteado para qualquer jogador; possuir um Monstro libera apenas escolhê-lo como preferido. A preferência valerá nas partidas quando a escolha do tipo de Monstro for implementada (L-07).</p>
    ${pubMonsters().every((m) => p.unlocked.includes(m.id)) ? "" : '<div class="row" style="margin:0 0 14px"><button class="btn ghost small" data-action="unlock-all">Liberar todos para avaliação (demo)</button></div>'}
    <div class="grid photos">${pubMonsters().map((m) => {
      const have = p.unlocked.includes(m.id), is = pref?.id === m.id;
      return `<div class="card monster-card${have ? "" : " locked"}"><div class="monster-img">${art(m)}</div>
        <span class="tag ${have ? "ok" : ""}" style="margin-top:10px">${is ? "★ Preferido" : have ? "Desbloqueado" : "🔒 Bloqueado"}</span>
        <h3 style="margin:8px 0 2px">${esc(m.name)}</h3><p class="muted small" style="margin:0 0 6px">${esc(m.description || m.specialty)}</p>
        <p class="small muted" style="margin:0 0 8px">Domínio: não implementado (aguarda progressão, PGD-11)</p>
        <div class="row" style="gap:6px">${have ? `<a class="btn small" href="/perfil/monstros/${esc(m.slug)}/manual" data-link>Manual</a>` : ""}<a class="btn ghost small" href="/monstros/${esc(m.slug)}" data-link>Ficha</a>
        ${have ? (is ? "" : `<button class="btn small" data-action="prefer" data-id="${m.id}">Tornar preferido</button>`) : '<a class="btn small" href="/loja" data-link>Desbloquear na loja</a>'}</div></div>`;
    }).join("")}</div>`);
}
// Manual do Monstro: só para quem o possui. Regras resumidas de docs/INFECCAO.md (ver manuais.js).
function manualPage(slug) {
  const p = me();
  if (!p) return accountPage();
  const m = pubMonsters().find((x) => x.slug === slug), man = m && MANUAIS[m.id];
  if (!man) return null;
  if (!p.unlocked.includes(m.id)) return profileShell("/perfil/monstros", `<p class="notice">O manual de ${esc(m.name)} fica disponível depois de desbloquear o Monstro.</p><a class="btn small" href="/loja" data-link>Ir à loja</a>`);
  const li = (a) => `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  return profileShell("/perfil/monstros", `<a href="/perfil/monstros" data-link class="mono small">← voltar a Meus Monstros</a>
    <div class="manual">
      <div class="monster-img">${art(m)}</div>
      <div><p class="kicker">Manual do Monstro</p><h2 style="margin:4px 0 2px">${esc(m.name)}</h2><p class="muted">${esc(m.specialty)}</p>
        <h3>Como usar</h3><ol>${man.passos.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
        <h3>O que infecta</h3><p>${esc(man.conta)}</p>
        <h3>O que não conta</h3><p>${esc(man.nao)}</p></div></div>
    <h3>Como funciona a infecção (vale para todos os Monstros)</h3>${li(INFECCAO_GERAL)}
    <p class="notice"><b>Dica:</b> ${esc(man.dica)}</p>
    <p class="doc-hook">Se quiser mais dicas e técnicas para ser imbatível com ${esc(m.name)}, consulte o <button class="link-btn" data-action="open-book" data-id="${m.id}">livro do ${esc(m.name.slice(2))}</button> no Arquivo dos Monstros, na loja oficial do site.</p>`);
}
let libF = { monster: "", type: "", col: "" };
export function libraryPage() {
  const p = me();
  if (!p) return accountPage();
  const mine = visDocs().filter(owns);
  const list = mine.filter((d) => (!libF.monster || d.monsterId === Number(libF.monster)) && (!libF.type || d.type === libF.type) && (!libF.col || docsOf(S().collections.find((c) => c.id === Number(libF.col)) ?? { docIds: [] }).includes(d)));
  const sel = (k, label, opts) => `<div><label for="lf-${k}">${label}</label><select id="lf-${k}" data-input="lib-filter" data-key="${k}"><option value="">Todos</option>${opts.map(([v, l]) => `<option value="${v}"${String(v) === libF[k] ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>`;
  return profileShell("/perfil/biblioteca", mine.length ? `
    <div class="form-grid" style="margin-bottom:16px">${sel("monster", "Monstro", pubMonsters().map((m) => [m.id, m.name]))}${sel("type", "Tipo de documento", Object.entries(DOC_TYPES))}${sel("col", "Coleção", S().collections.map((c) => [c.id, c.name]))}</div>
    ${list.length ? `<div class="grid">${list.map(docCard).join("")}</div>` : '<p class="muted">Nenhum documento com esses filtros.</p>'}`
    : '<p class="muted">Sua biblioteca está vazia. Os documentos adquiridos no <a href="/loja" data-link>Arquivo dos Monstros</a> aparecem aqui.</p>');
}
function docPage(id) {
  const d = visDocs().find((x) => x.id === id);
  if (!d) return null;
  const have = owns(d);
  const paras = (t) => esc(t).split(/\n\n+/).map((x) => `<p>${x.replace(/\n/g, "<br>")}</p>`).join("");
  const cols = S().collections.filter((c) => c.visible && docsOf(c).includes(d));
  const next = d.chapter ? visDocs().find((x) => x.monsterId === d.monsterId && x.chapter === d.chapter + 1) : null;
  // O fim de um livro aponta para o capítulo I do próximo Monstro (o gancho do capítulo VII fala dele).
  const nextBook = d.chapter === 7 ? visDocs().find((x) => x.monsterId === (d.monsterId % 10) + 1 && x.chapter === 1) : null;
  const nextBox = next
    ? `<div class="doc-next"><p class="doc-type">Próximo capítulo · ${owns(next) ? "na sua biblioteca" : money(next.price)}</p>
        <a href="/arquivo/${next.id}" data-link class="doc-next-title">${chapterLabel(next)}${esc(next.title)} →</a></div>`
    : nextBook ? `<div class="doc-next"><p class="doc-type">Fim do livro · próximo: ${esc(nextBook.book)} · ${owns(nextBook) ? "na sua biblioteca" : money(nextBook.price)}</p>
        <a href="/arquivo/${nextBook.id}" data-link class="doc-next-title">${chapterLabel(nextBook)}${esc(nextBook.title)} →</a></div>`
    : d.chapter ? `<div class="doc-next"><p class="doc-type">Fim do livro</p><a href="/loja" data-link class="doc-next-title">Abrir o livro de outro Monstro →</a></div>` : "";
  return `<section class="section"><div class="wrap">
    <a href="${have ? "/perfil/biblioteca" : "/loja"}" data-link class="mono small">← ${have ? "voltar à biblioteca" : "voltar ao Arquivo"}</a>
    <article class="doc-paper paper-${esc(d.type)}" style="margin-top:18px">
      ${d.type === "confidencial" ? '<span class="doc-stamp" aria-hidden="true">Confidencial</span>' : ""}
      <p class="doc-type">${chapterLabel(d)}${esc(DOC_TYPES[d.type] ?? d.type)} · ${esc(d.book ?? "Arquivo dos Monstros")}</p>
      <h1 class="doc-title">${esc(d.title)}</h1><p class="doc-meta">${esc(d.author)}${d.chapter ? "" : ` · ${esc(d.date)}`}</p>
      ${d.pending ? `<p class="doc-pending">${esc(PENDING_NOTE)}</p>` : ""}
      ${paras(d.intro)}
      ${d.technique ? `<p class="doc-technique"><b>Técnica real:</b> ${esc(d.technique)}</p>` : ""}
      ${have ? `<h2>Método</h2><ul>${esc(d.strategies).split("\n").map((x) => `<li>${x}</li>`).join("")}</ul>
        <h2>Registro de uma partida</h2><div class="doc-log">${paras(d.examples)}</div>
        <h2>Quando desconfiarem</h2>${paras(d.suspicion)}
        ${d.hook ? `<p class="doc-hook">${esc(d.hook)}</p>` : ""}${nextBox}`
      : `<div class="doc-locked"><p class="doc-seal">Lacrado</p><p>O resto desta página foi selado por quem a escreveu: <b>o método passo a passo</b>, <b>o registro de uma partida</b> e <b>o que fazer quando desconfiarem de você</b>.</p>
        <div class="row"><button class="btn small" data-action="buy-doc" data-kind="doc" data-id="${d.id}">Romper o lacre por ${money(d.price)} (demo)</button>
        ${cols.map((c) => `<button class="btn ghost small" data-action="buy-doc" data-kind="col" data-id="${c.id}">${esc(c.name)}: ${money(c.price)} (demo)</button>`).join("")}</div></div>`}
    </article></div></section>`;
}

/* ============ Loja: A Monstros · B Arquivo dos Monstros · C Personalização ============ */
let storeTab = "monstros";
export function storeSections(cosmeticsHtml) {
  const tabs = [["monstros", "A · Monstros"], ["arquivo", "B · Arquivo dos Monstros"], ["personalizacao", "C · Personalização"]];
  return `<div class="tabs store-tabs" role="tablist" aria-label="Seções da loja">${tabs.map(([id, l]) => `<button role="tab" aria-selected="${id === storeTab}" data-action="storetab" data-id="${id}">${l}</button>`).join("")}</div>
  ${storeTab === "monstros" ? monsterStore() : storeTab === "arquivo" ? archiveStore() : cosmeticsHtml}`;
}
function monsterStore() {
  const p = me();
  const list = pubMonsters().filter((m) => storeOf(m).available);
  return `<p class="muted small">Qualquer Monstro pode ser sorteado para qualquer jogador. Desbloquear libera apenas escolhê-lo como preferido em "Meus Monstros". Aquisição só demonstrativa.</p>
  <div class="grid photos">${list.map((m) => {
    const e = storeOf(m), have = p?.unlocked.includes(m.id);
    return `<div class="card monster-card${have ? "" : " locked"}">
      <div class="monster-img">${art(m)}</div>
      <span class="tag ${have ? "ok" : ""}" style="margin-top:10px">${have ? "Desbloqueado" : "🔒 Bloqueado"}</span>
      <h3 style="margin:8px 0 2px">${esc(m.name)}</h3><p class="muted small">${esc(m.specialty)}</p>
      <p class="small" style="margin:0 0 8px">Compra avulsa: ${money(e.monsterPrice)} · Progressão no jogo: a definir</p>
      <div class="row" style="gap:6px"><a class="btn ghost small" href="/monstros/${esc(m.slug)}" data-link>Detalhes</a>
      ${have ? "" : `<button class="btn small" data-action="unlock" data-id="${m.id}">Desbloquear (demo)</button>`}</div></div>`;
  }).join("")}</div>`;
}
let archMonster = "";
function archiveStore() {
  const cols = S().collections.filter((c) => c.visible && docsOf(c).length && !c.monsterId);
  const bookCol = (m) => S().collections.find((c) => c.visible && c.monsterId === m.id);
  const level = (d) => (d.difficulty ? `<span class="tag">Dificuldade ${d.difficulty} de 5</span>` : "");
  const books = pubMonsters().filter((m) => !archMonster || m.id === Number(archMonster))
    .map((m) => ({ m, docs: visDocs().filter((d) => d.monsterId === m.id).sort((a, b) => (a.chapter ?? 99) - (b.chapter ?? 99)) }))
    .filter((b) => b.docs.length);
  return `<div class="archive-intro"><p class="kicker">Arquivo dos Monstros</p>
    <p>Cada Monstro deixou um livro para quem viesse depois. <b>Sete capítulos, sete técnicas reais</b> de interrogatório policial, persuasão, retórica e mentalismo, adaptadas ao jogo por quem já venceu com elas.</p>
    <p class="small muted">Nenhum capítulo muda as regras: elas são públicas e gratuitas no manual do app. O que você compra é o que os outros jogadores ainda não sabem.</p></div>
  ${cols.map((c) => `<div class="card bundle${c.codex ? " codex" : ""}" style="margin-top:12px"><div><span class="tag">${c.codex ? "Codex" : "Coleção"} · ${docsOf(c).length} capítulos</span><h3 style="margin:8px 0 4px">${esc(c.name)}</h3>
    <p class="muted small" style="margin:0">${esc(c.description)}</p></div>
    <div class="row"><span class="small">${fullPrice(c) > c.price ? `De <s>${money(fullPrice(c))}</s> por apenas ` : ""}<b class="price">${money(c.price)}</b></span><button class="btn small" data-action="buy-doc" data-kind="col" data-id="${c.id}">Adquirir coleção (demo)</button></div></div>`).join("")}
  <div class="row" style="margin:14px 0"><label for="arch-m" style="margin:0">Livro</label><select id="arch-m" data-input="arch-monster" style="max-width:260px"><option value="">Todos os Monstros</option>${pubMonsters().map((m) => `<option value="${m.id}"${String(m.id) === archMonster ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></div>
  ${books.map(({ m, docs }) => `<section class="book"><div class="book-head"><div><p class="doc-kicker">${esc(m.name)}</p><h3>${esc(docs[0].book ?? m.name)}</h3></div>
    <span class="small muted">${level(docs[0])} ${docs.filter(owns).length} de ${docs.length} capítulos na sua biblioteca${docs[0].pending ? " · ainda não está no beta" : ""}</span></div>
    <div class="book-pages">${docs.map(docCard).join("")}</div>
    ${(() => { const c = bookCol(m); return c && docs.some((d) => !owns(d)) ? `<div class="row book-deal"><span class="small">Livro completo: <s class="muted">${money(fullPrice(c))}</s> <b class="price">${money(c.price)}</b></span>
      <button class="btn small" data-action="buy-doc" data-kind="col" data-id="${c.id}">Levar os 7 capítulos (demo)</button></div>` : ""; })()}</section>`).join("")}
`;
}

/* ============ Rankings ============ */
let rankCat = null;
// Exemplo FICTÍCIO e determinístico, só para visualizar o layout. Nunca exibido como resultado real.
function demoRows(cat) {
  const seedN = cat.id.length * 7;
  return Array.from({ length: 10 }, (_, i) => {
    const matches = 6 + ((seedN + i * 11) % 30);
    const raw = cat.id === "monstros-eliminados" ? 14 - i : cat.id === "melhor-detetive" ? 40 - i * 3 : cat.id === "desempenho-monstro" ? 2.4 - i * 0.15 : 78 - i * 4;
    const score = cat.id === "desempenho-monstro" ? raw.toFixed(2) : cat.id.match(/monstro$|inocente/) ? `${raw}%` : raw;
    return { name: `Jogador fictício ${String(i + 1).padStart(2, "0")}`, avatar: (i + seedN) % TONES.length, score, matches };
  });
}
export function rankingsPage() {
  const cats = S().rankingCats.filter((c) => c.visible);
  if (!cats.length) return page("Classificação", "Rankings", `<p class="muted">Nenhuma categoria publicada.</p>`);
  const cat = cats.find((c) => c.id === rankCat) ?? cats[0];
  const rows = SX().rankingDemo ? demoRows(cat) : [];
  return page("Classificação", "Rankings", `
    <div class="tabs" role="tablist" aria-label="Categorias">${cats.map((c) => `<button role="tab" aria-selected="${c === cat}" data-action="rankcat" data-id="${c.id}">${esc(c.name)}</button>`).join("")}</div>
    <div class="paper" style="margin-bottom:16px"><h3>${esc(cat.name.toUpperCase())}</h3><p style="margin:0"><b>Critério:</b> ${esc(cat.criterion)}</p>
      <p class="small" style="margin:6px 0 0"><b>Desempate:</b> ${esc(cat.tie)} · <b>Mínimo:</b> ${cat.min} ${cat.min === 1 ? "partida" : "partidas"} · Critério proposto, aguarda aprovação (PGD-11).</p></div>
    <p class="notice"><b>Ainda não há resultados reais:</b> o histórico de partidas não é registrado no beta (D-30).${rows.length ? ` A tabela abaixo é um <b>exemplo fictício</b> para visualizar o layout.` : ""}</p>
    ${rows.length ? `<div class="table-wrap"><table class="rank"><caption class="sr-only">Exemplo fictício</caption><thead><tr><th>#</th><th>Jogador</th><th>Pontuação</th><th>Partidas</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr><td class="mono">${i + 1}º</td><td><span class="row" style="flex-wrap:nowrap;gap:10px">${avatar(r.avatar, 32)}${esc(r.name)}</span></td><td class="mono">${r.score}</td><td>${r.matches}</td></tr>`).join("")}
    </tbody></table></div><p class="small muted"><span class="demo">EXEMPLO FICTÍCIO</span> Nomes e números gerados, sem relação com partidas reais.</p>` : ""}`);
}

/* ============ Rotas públicas ============ */
export const NAV_EXTRA = [{ path: "/rankings", label: "Rankings" }];
export function portalPage(path) {
  const routes = {
    "/rankings": ["Rankings", rankingsPage],
    "/parceiros": ["Parceiros", partnersPage],
    "/afiliados": ["Seja um afiliado", affiliatePage],
    "/contato": ["Contato", contactPage],
    "/termos": ["Termos de uso", () => page("Institucional", "Termos de uso", textBlock(X().terms))],
    "/privacidade": ["Política de privacidade", () => page("Institucional", "Política de privacidade", textBlock(X().privacy))],
    "/conta": ["Conta", () => accountPage("entrar")],
    "/conta/cadastro": ["Criar conta", () => accountPage("cadastro")],
    "/conta/recuperar": ["Recuperar acesso", () => accountPage("recuperar")],
    "/perfil": ["Perfil", profilePage],
    "/afiliado": ["Área do afiliado", affiliateAreaPage],
    "/perfil/monstros": ["Meus Monstros", myMonstersPage],
    "/perfil/biblioteca": ["Biblioteca", libraryPage],
  };
  if (routes[path]) return { path: path.startsWith("/conta") || path.startsWith("/perfil") ? "/conta" : path, label: routes[path][0], view: routes[path][1] };
  const r = path.match(/^\/r\/([A-Za-z0-9]+)(?:\/([a-z0-9-]+))?$/);
  if (r) return { path: "/conta", label: "Convite", view: () => referralPage(r[1], r[2]) };
  const mm = path.match(/^\/perfil\/monstros\/([a-z0-9-]+)\/manual$/);
  if (mm) { const html = manualPage(mm[1]); if (html) return { path: "/conta", label: "Manual do Monstro", view: () => html }; }
  const g = path.match(/^\/arquivo\/(\d+)$/);
  if (g) {
    const html = docPage(Number(g[1]));
    if (html) return { path: "/loja", label: "Arquivo dos Monstros", view: () => html };
  }
  return null;
}
export const accountLink = () => (me() ? { path: "/painel", label: "Painel" } : { path: "/conta", label: "Entrar" });

/* ============ Ações e formulários públicos ============ */
const requireLogin = () => {
  if (me()) return true;
  toast("Entre na sua conta para continuar.");
  navigate("/conta");
  return false;
};
export const portalActions = {
  ...affiliateActions,
  sound(el) {
    snd.on = !snd.on;
    saveSnd();
    snd.on ? play() : stop();
    el.setAttribute("aria-pressed", String(snd.on));
    el.textContent = snd.on ? "♪ Som ligado" : "♪ Som desligado";
  },
  storetab(el) { storeTab = el.dataset.id; rerender(); },
  rankcat(el) { rankCat = el.dataset.id; rerender(); },
  "auth-back"() { authStep = null; rerender(); },
  async signout() { const err = await sair(); if (err) return toast(err); toast("Você saiu."); navigate("/"); },
  avatar(el) { me().avatar = Number(el.dataset.id); db.save(); rerender(); },
  unlock(el) {
    if (!requireLogin()) return;
    me().unlocked.push(Number(el.dataset.id));
    db.save();
    rerender();
    toast("Demonstração: Monstro desbloqueado neste navegador. Nenhuma cobrança foi feita.");
  },
  "unlock-all"() {
    if (!requireLogin()) return;
    me().unlocked = [...new Set([...me().unlocked, ...pubMonsters().map((m) => m.id)])];
    db.save();
    rerender();
    toast("Demonstração: todos os Monstros liberados neste navegador para avaliação. Nenhuma cobrança foi feita.");
  },
  "open-book"(el) { storeTab = "arquivo"; archMonster = el.dataset.id; navigate("/loja"); },
  "buy-doc"(el) {
    if (!requireLogin()) return;
    const ids = el.dataset.kind === "col" ? docsOf(S().collections.find((c) => c.id === Number(el.dataset.id))).map((d) => d.id) : [Number(el.dataset.id)];
    me().docs = [...new Set([...me().docs, ...ids])];
    db.save();
    rerender();
    toast("Demonstração: documento na sua biblioteca. Nenhuma cobrança foi feita.");
  },
  prefer(el) {
    const id = el.dataset.id;
    me().preferred = id === "random" ? "random" : Number(id);
    db.save();
    rerender();
    toast(id === "random" ? "Monstro preferido: aleatório." : "Monstro preferido atualizado.");
  },
};
const isHttp = (u) => /^https?:\/\/[^\s]+\.[^\s]+/i.test(u);
// Aparências-base dos civis (aprovadas em 18/11/2026). Cadastro: escolhe o personagem (masculino ou feminino) e uma das 4 daquele tipo.
export const LOOKS = [["m1", "Masculino 1"], ["m2", "Masculino 2"], ["m3", "Masculino 3"], ["m4", "Masculino 4"],
  ["f1", "Feminino 1"], ["f2", "Feminino 2"], ["f3", "Feminino 3"], ["f4", "Feminino 4"]];
export const lookOpts = (g, cur, kind) => LOOKS.filter(([id]) => id[0] === g).map(([id, label]) => kind === "button"
  ? `<button class="look-opt" data-action="aparencia" data-id="${id}" aria-pressed="${id === cur}" aria-label="${label}"><img src="img/civis/${id}-mini.webp" alt="" loading="lazy"><span>${label}</span></button>`
  : `<label class="look-opt"><input type="radio" name="aparencia" value="${id}"><img src="img/civis/${id}-mini.webp" alt="" loading="lazy"><span>${label}</span></label>`).join("");

/** Desliga os botões do formulário enquanto a chamada roda (evita envio duplicado). */
async function ocupado(f, fn) {
  const btns = [...f.querySelectorAll("button")];
  btns.forEach((b) => (b.disabled = true));
  try { return await fn(); } finally { btns.forEach((b) => (b.disabled = false)); }
}
export const portalForms = {
  ...affiliateForms,
  async auth(f) {
    const mode = f.dataset.mode, email = f.elements.email.value.trim(), password = f.elements.password?.value ?? "";
    const name = f.elements.name?.value.trim(), sexo = f.elements.sexo?.value, aparencia = f.elements.aparencia?.value;
    if (mode === "cadastro" && !(LOOKS.some(([id]) => id === aparencia) && aparencia[0] === sexo)) return toast("Escolha uma das 4 aparências do seu personagem.");
    const err = await ocupado(f, () => mode === "entrar" ? entrar(email, password) : mode === "cadastro" ? cadastrar(email, password, name, aparencia) : pedirRecuperacao(email));
    if (err) return toast(err);
    if (mode === "entrar") return navigate("/painel");
    authStep = { mode, email };
    rerender();
    toast("Enviamos um código de 6 dígitos para o seu e-mail.");
  },
  async otp(f) {
    if (!/^\d{6}$/.test(f.elements.code.value)) return toast("O código tem 6 dígitos.");
    const err = await ocupado(f, () => confirmarCadastro(authStep.email, f.elements.code.value));
    if (err) return toast(err);
    authStep = null;
    navigate("/painel");
  },
  async reset(f) {
    if (!/^\d{6}$/.test(f.elements.code.value)) return toast("O código tem 6 dígitos.");
    const err = await ocupado(f, () => redefinirSenha(authStep.email, f.elements.code.value, f.elements.password.value));
    if (err) return toast(err);
    authStep = null;
    toast("Senha nova salva.");
    navigate("/painel");
  },
  affiliate(f) {
    const url = f.elements.url.value.trim();
    if (!isHttp(url)) return toast("Informe um link começando com https://");
    S().affiliates.push({ id: nextId(S().affiliates), name: f.elements.name.value.trim(), url, about: f.elements.about.value.trim(), status: "pendente", at: Date.now() });
    if (db.save()) { f.reset(); toast("Candidatura registrada (demonstração, só neste navegador)."); }
  },
};
export const portalInputs = {
  ...affiliateInputs,
  "lib-filter"(el) { libF[el.dataset.key] = el.value; rerender(); },
  "arch-monster"(el) { archMonster = el.value; rerender(); },
  volume(el) {
    snd.volume = Number(el.value);
    if (audio) { clearInterval(fadeTimer); audio.volume = snd.volume; }
    saveSnd();
  },
};

/* ============ Painel: módulos novos ============ */
const field = ([k, label, type = "text", max = 200], v) =>
  type === "select"
    ? `<div><label for="g-${k}">${label}</label><select id="g-${k}" name="${k}">${max.map(([o, l]) => `<option value="${o}"${String(o) === String(v) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></div>`
    : type === "textarea"
    ? `<div style="grid-column:1/-1"><label for="g-${k}">${label}</label><textarea id="g-${k}" name="${k}" maxlength="${max}">${esc(v ?? "")}</textarea></div>`
    : type === "checkbox"
      ? `<label class="check" style="grid-column:1/-1"><input type="checkbox" name="${k}"${v ? " checked" : ""}> ${label}</label>`
      : `<div><label for="g-${k}">${label}</label><input id="g-${k}" name="${k}" type="${type}" ${type === "number" ? 'min="0" step="0.01" required' : `maxlength="${max}"`} value="${esc(v ?? "")}"></div>`;
const formOf = (name, spec, obj, extra = "") => `<form data-form="${name}" class="form-grid"><input type="hidden" name="id" value="${obj.id ?? obj.monsterId ?? ""}">
  ${spec.map((s) => field(s, obj[s[0]])).join("")}${extra}
  <div class="row" style="grid-column:1/-1;margin-top:14px"><button class="btn">Salvar</button><button type="button" class="btn ghost" data-action="close">Cancelar</button></div></form>`;
const readForm = (f, spec) => Object.fromEntries(spec.map(([k, , type]) => [k, type === "checkbox" ? f.elements[k].checked : type === "number" ? Math.max(0, Number(f.elements[k].value) || 0) : f.elements[k].value.trim()]));
const top = (title, btn = "") => `<div class="admin-top"><h1 style="margin:0">${title}</h1>${btn}</div>`;
const listItem = (main, sub, tag, btns) => `<div class="list-item"><div style="min-width:0"><b>${main}</b><div class="small muted">${sub}</div></div>
  <div class="row" style="gap:6px;justify-content:flex-end">${tag}${btns}</div></div>`;

const STORE_SPEC = [["available", "Monstro disponível na loja", "checkbox"], ["monsterPrice", "Preço demonstrativo do Monstro (R$)", "number"]];
const DOC_SPEC = () => [["title", "Título"], ["monsterId", "Monstro", "select", S().monsters.map((m) => [m.id, m.name])], ["type", "Tipo", "select", Object.entries(DOC_TYPES)], ["author", "Autor (no universo)"], ["date", "Data (no universo)"], ["price", "Preço demonstrativo (R$)", "number"],
  ["book", "Livro"], ["chapter", "Capítulo (1 a 7)", "number"], ["technique", "Técnica real (aparece na prévia)"],
  ["intro", "Abertura narrativa (prévia gratuita)", "textarea", 6000], ["strategies", "Método: uma estratégia por linha", "textarea", 6000], ["examples", "Registro de uma partida", "textarea", 6000], ["suspicion", "Quando desconfiarem", "textarea", 6000], ["hook", "Gancho final (leva ao próximo capítulo)", "textarea", 600], ["visible", "Disponível na loja", "checkbox"]];
const COL_SPEC = [["name", "Nome da coleção"], ["price", "Preço demonstrativo (R$)", "number"], ["description", "Descrição", "textarea", 400], ["all", "Incluir todos os documentos (atuais e futuros)", "checkbox"], ["visible", "Disponível na loja", "checkbox"]];
const PARTNER_SPEC = [["name", "Nome"], ["url", "Link externo (https://)", "url"], ["description", "Descrição", "textarea", 300], ["visible", "Exibir no site", "checkbox"]];
const RANK_SPEC = [["name", "Nome da categoria"], ["min", "Mínimo de partidas", "number"], ["criterion", "Critério", "textarea", 600], ["tie", "Desempate", "textarea", 300], ["visible", "Exibir no site", "checkbox"]];

function storeAdmin() {
  return `${top("Monstros na loja")}
  <p class="muted small">Preços demonstrativos. Desbloquear um Monstro só libera escolhê-lo como preferido (regra anti-vantagem aprovada).</p>
  <div class="card">${S().monsters.map((m) => { const e = storeOf(m);
    return listItem(esc(m.name), `Preço ${money(e.monsterPrice)}`, `<span class="tag ${e.available ? "ok" : "red"}">${e.available ? "Na loja" : "Fora"}</span>`,
      `<button class="btn ghost small" data-action="st-edit" data-id="${m.id}">Editar</button>`); }).join("")}</div>`;
}
function archiveAdmin() {
  return `${top("Arquivo dos Monstros", '<div class="row" style="gap:6px"><button class="btn" data-action="doc-new">+ Documento</button><button class="btn ghost" data-action="col-new">+ Coleção</button></div>')}
  <p class="muted small">Documentos narrativos à venda (preços demonstrativos). A abertura é a prévia gratuita; o restante só aparece para quem tem o documento.</p>
  <h3>Coleções</h3><div class="card">${S().collections.map((c) => listItem(esc(c.name), `${docsOf(c).length} documentos · ${money(c.price)}${c.all ? " · inclui todos" : ""}`, `<span class="tag ${c.visible ? "ok" : "red"}">${c.visible ? "Na loja" : "Oculta"}</span>`,
    `<button class="btn ghost small" data-action="col-edit" data-id="${c.id}">Editar</button><button class="btn ghost small" data-action="col-del" data-id="${c.id}">Excluir</button>`)).join("") || '<p class="muted">Nenhuma coleção.</p>'}</div>
  <h3 style="margin-top:18px">Documentos</h3><div class="card">${S().documents.map((d) => listItem(esc(d.title), `${esc(monsterOf(d)?.name ?? "")} · ${esc(DOC_TYPES[d.type] ?? d.type)} · ${money(d.price)}`, `<span class="tag ${d.visible ? "ok" : "red"}">${d.visible ? "Na loja" : "Oculto"}</span>`,
    `<button class="btn ghost small" data-action="doc-edit" data-id="${d.id}">Editar</button><button class="btn small" data-action="doc-toggle" data-id="${d.id}">${d.visible ? "Ocultar" : "Exibir"}</button>`)).join("")}</div>`;
}
const colDocsField = (c) => `<fieldset style="grid-column:1/-1;border:1px solid var(--line);margin-top:12px"><legend class="small">Documentos da coleção (se não incluir todos)</legend>
  ${S().documents.map((d) => `<label class="check"><input type="checkbox" name="doc" value="${d.id}"${c.docIds?.includes(d.id) ? " checked" : ""}> ${esc(d.title)} <span class="small muted">(${esc(monsterOf(d)?.name ?? "")})</span></label>`).join("")}</fieldset>`;
function partnersAdmin() {
  const list = S().partners;
  return `${top("Parceiros", `<button class="btn" data-action="pa-new">+ Cadastrar parceiro</button>`)}
  <p class="muted small">Empresas e projetos do proprietário exibidos no rodapé e na página Parceiros. Os links abrem em nova aba.</p>
  <div class="card">${list.length ? list.map((p) => listItem(esc(p.name), esc(p.url), `<span class="tag ${p.visible ? "ok" : "red"}">${p.visible ? "Visível" : "Oculto"}</span>`,
    `<button class="btn ghost small" data-action="pa-edit" data-id="${p.id}">Editar</button><button class="btn small" data-action="pa-toggle" data-id="${p.id}">${p.visible ? "Ocultar" : "Exibir"}</button><button class="btn ghost small" data-action="pa-del" data-id="${p.id}">Excluir</button>`)).join("") : `<p class="muted">Nenhum parceiro cadastrado.</p>`}</div>`;
}
const AFF_STATUS = ["pendente", "aprovado", "recusado"];
function affiliatesAdmin() {
  const list = S().affiliates;
  return `${top("Afiliados", DEMO)}
  <p class="muted small">Candidaturas enviadas pela página "Seja um afiliado" neste navegador. As condições do programa ainda não foram definidas (Agente 5).</p>
  <div class="table-wrap"><table><thead><tr><th>Nome</th><th>Canal</th><th>Público</th><th>Data</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.length ? list.map((a) => `<tr><td>${esc(a.name)}</td><td><a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.url)}</a></td><td class="small">${esc(a.about)}</td>
    <td>${new Date(a.at).toLocaleDateString("pt-BR")}</td><td><select data-input="aff-status" data-id="${a.id}" aria-label="Status de ${esc(a.name)}">${AFF_STATUS.map((s) => `<option${s === a.status ? " selected" : ""}>${s}</option>`).join("")}</select>${a.code ? `<div class="small mono">Código ${a.code}</div>` : ""}</td>
    <td><button class="btn ghost small" data-action="af-del" data-id="${a.id}">Excluir</button></td></tr>`).join("") : `<tr><td colspan="6" class="muted">Nenhuma candidatura.</td></tr>`}
  </tbody></table></div>`;
}
function rankingsAdmin() {
  return `${top("Rankings e categorias")}
  <p class="muted small">Critérios propostos, aguardam aprovação (PGD-11). Não há resultados reais: o histórico de partidas ainda não é registrado (D-30).</p>
  <form data-form="rank-demo" class="card"><label class="check"><input type="checkbox" name="demo"${SX().rankingDemo ? " checked" : ""}> Exibir no site o exemplo fictício (marcado como EXEMPLO FICTÍCIO)</label>
    <button class="btn small" style="margin-top:8px">Salvar</button></form>
  <div class="card" style="margin-top:14px">${S().rankingCats.map((c) => listItem(esc(c.name), esc(c.criterion), `<span class="tag ${c.visible ? "ok" : "red"}">${c.visible ? "Visível" : "Oculta"}</span>`,
    `<button class="btn ghost small" data-action="rk-edit" data-id="${c.id}">Editar</button>`)).join("")}</div>`;
}
export const PORTAL_MODULES = [
  { path: "/admin/loja-monstros", label: "Monstros na loja", view: storeAdmin },
  { path: "/admin/arquivo", label: "Arquivo dos Monstros", view: archiveAdmin },
  { path: "/admin/rankings", label: "Rankings", view: rankingsAdmin },
  { path: "/admin/parceiros", label: "Parceiros", view: partnersAdmin },
  { path: "/admin/afiliados", label: "Afiliados", view: affiliatesAdmin },
  { path: "/admin/pagamentos-afiliados", label: "Pagamentos de Afiliados", view: payoutsAdmin },
  { path: "/admin/cupons", label: "Cupons", view: couponsAdmin },
];

const byId = (list, el) => list.find((x) => String(x.id) === el.dataset.id);
const done = (msg) => { if (db.save()) { closeDialog(); refresh(); toast(msg); } };
export const portalAdminActions = {
  "doc-new": () => openDialog("Novo documento", formOf("doc", DOC_SPEC(), { visible: true, price: docPrice, type: "diario" })),
  "doc-edit": (el) => openDialog("Editar documento", formOf("doc", DOC_SPEC(), byId(S().documents, el))),
  "doc-toggle": (el) => { const d = byId(S().documents, el); d.visible = !d.visible; done(d.visible ? "Documento na loja." : "Documento oculto."); },
  "col-new": () => openDialog("Nova coleção", formOf("col", COL_SPEC, { visible: true, docIds: [] }, colDocsField({ docIds: [] }))),
  "col-edit": (el) => { const c = byId(S().collections, el); openDialog("Editar coleção", formOf("col", COL_SPEC, c, colDocsField(c))); },
  "col-del": (el) => { if (!confirm("Excluir esta coleção? Documentos já adquiridos continuam na biblioteca.")) return; S().collections = S().collections.filter((x) => x !== byId(S().collections, el)); done("Coleção excluída."); },
  "st-edit": (el) => { const m = S().monsters.find((x) => x.id === Number(el.dataset.id)); openDialog(`Loja: ${esc(m.name)}`, formOf("store", STORE_SPEC, storeOf(m))); },
  "pa-new": () => openDialog("Novo parceiro", formOf("partner", PARTNER_SPEC, { visible: true }, `<input type="hidden" name="image" value="">${imageField()}`)),
  "pa-edit": (el) => { const p = byId(S().partners, el); openDialog("Editar parceiro", formOf("partner", PARTNER_SPEC, p, `<input type="hidden" name="image" value="${esc(p.logo)}">${imageField()}`)); },
  "pa-toggle": (el) => { const p = byId(S().partners, el); p.visible = !p.visible; done(p.visible ? "Parceiro exibido." : "Parceiro oculto."); },
  "pa-del": (el) => { if (!confirm("Excluir este parceiro?")) return; S().partners = S().partners.filter((x) => x !== byId(S().partners, el)); done("Parceiro excluído."); },
  "af-del": (el) => { if (!confirm("Excluir esta candidatura?")) return; S().affiliates = S().affiliates.filter((x) => x !== byId(S().affiliates, el)); done("Candidatura excluída."); },
  "rk-edit": (el) => openDialog("Editar categoria", formOf("rank", RANK_SPEC, byId(S().rankingCats, el))),
};
export const portalAdminForms = {
  doc(f) {
    const spec = DOC_SPEC(), data = readForm(f, spec);
    if (!data.title) return toast("Informe o título.");
    const list = S().documents, id = Number(f.elements.id.value) || nextId(list);
    const d = { ...list.find((x) => x.id === id), id, ...data, monsterId: Number(data.monsterId) };
    const i = list.findIndex((x) => x.id === id);
    i >= 0 ? (list[i] = d) : list.push(d);
    done("Documento salvo.");
  },
  col(f) {
    const data = readForm(f, COL_SPEC);
    if (!data.name) return toast("Informe o nome.");
    const docIds = [...f.querySelectorAll('input[name="doc"]:checked')].map((x) => Number(x.value));
    if (!data.all && !docIds.length) return toast("Escolha documentos ou marque \"incluir todos\".");
    const list = S().collections, id = Number(f.elements.id.value) || nextId(list);
    const c = { id, ...data, docIds };
    const i = list.findIndex((x) => x.id === id);
    i >= 0 ? (list[i] = c) : list.push(c);
    done("Coleção salva.");
  },
  store(f) {
    const m = S().monsters.find((x) => x.id === Number(f.elements.id.value));
    Object.assign(storeOf(m), readForm(f, STORE_SPEC));
    done("Loja e guia salvos.");
  },
  partner(f) {
    const data = readForm(f, PARTNER_SPEC);
    if (!data.name) return toast("Informe o nome.");
    if (!isHttp(data.url)) return toast("O link precisa começar com https://");
    const list = S().partners, id = Number(f.elements.id.value) || nextId(list);
    const p = { id, ...data, logo: imagemSegura(f.elements.image.value) };
    const i = list.findIndex((x) => x.id === id);
    i >= 0 ? (list[i] = p) : list.push(p);
    done("Parceiro salvo.");
  },
  rank(f) {
    const c = S().rankingCats.find((x) => x.id === f.elements.id.value);
    const data = readForm(f, RANK_SPEC);
    if (!data.name) return toast("Informe o nome.");
    Object.assign(c, data, { min: Math.max(1, Math.round(data.min)) });
    done("Categoria salva.");
  },
  "rank-demo"(f) { SX().rankingDemo = f.elements.demo.checked; done("Preferência salva."); },
};
export const portalAdminInputs = {
  "aff-status"(el) { const a = byId(S().affiliates, el); a.status = el.value; if (a.status === "aprovado") onAffiliateApproved(a); db.save(); refresh(); toast(`Status: ${a.status}.`); },
};
