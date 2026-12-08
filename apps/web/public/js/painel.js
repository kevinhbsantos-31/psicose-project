// Painel principal do jogador (/painel). Composição: menu de tábuas à esquerda, personagem no centro, JOGAR embaixo à direita.
// Reaproveita as páginas do perfil (portal.js) sem moldura. Mesma ordem e nomes do painel do app (apps/mobile/src/screens/HomeScreen.tsx).
import { BRAND, db, esc, navigate, rerender, toast } from "./app.js";
import { CENARIOS, animarPalco, cenarioHtml, cenarioValido, figuraHtml } from "./palco.js";
import { ARTE_PRONTA, VAGAS, pecasDaVaga, possui, roupaValida } from "./roupas.js";
import { salvarAparencia } from "./conta.js";
import { avatar, libraryPage, me, myMonstersPage, panelView, profileAchievements, profileAvatar, profileStats, rankingsPage, soundControl, LOOKS, lookOpts } from "./portal.js";

// Ícones em traço simples (viewBox 24), sem dependências.
const ICONS = {
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>',
  estatisticas: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  ranking: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4M12 13v4M8 21h8l-1-4H9z"/>',
  conquistas: '<circle cx="12" cy="9" r="6"/><path d="M8.5 14 7 22l5-3 5 3-1.5-8M12 6.5l.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3z"/>',
  inventario: '<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2M9 12h6"/>',
  monstros: '<path d="M5 4l3 4h8l3-4-1 8a6 6 0 0 1-12 0zM9.5 12.5h.01M14.5 12.5h.01M10 16.5h4"/>',
  skins: '<path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3a4 4 0 0 1-8 0z"/>',
  config: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  ajuda: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01"/>',
  manual: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21a2 2 0 0 1 2-2h13v2M8 7h7M8 11h5"/>',
  som: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[k]}</svg>`;

// Escolha só visual. Sem aparência ainda (contas antigas): mostra as 8; depois, só as 4 do mesmo tipo de personagem.
const look = () => LOOKS.find(([id]) => id === me()?.aparencia)?.[0]; // valida o que vem do localStorage antes de virar caminho de imagem
const lookPicker = () => `<h2>Aparência do personagem</h2>
  <p class="muted small">Escolha como seu civil aparece no painel. É só visual e pode ser trocada quando quiser.</p>
  ${["m", "f"].filter((g) => !look() || look()[0] === g).map((g) => `<div class="look-pick">${lookOpts(g, look(), "button")}</div>`).join("")}`;
// Guarda-roupa (D-73): uma peça por vaga; jaqueta e sobretudo dividem a vaga "externa". Só peças que o jogador possui.
const roupa = () => roupaValida(me()?.roupa, me());
export const roupaBotoes = (atual, vagaOk = (id) => true, acao = "roupa") => VAGAS.map(([vaga, rotulo]) => `<p class="small muted" style="margin:10px 0 4px">${rotulo}</p>
  <div class="row">${[...(vaga === "externa" ? [{ id: "", nome: "Nenhuma" }] : []), ...pecasDaVaga(vaga).filter((r) => vagaOk(r.id))].map((r) =>
    `<button class="btn ghost small" data-action="${acao}" data-vaga="${vaga}" data-id="${r.id}" aria-pressed="${atual[vaga] === r.id}">${esc(r.nome)}</button>`).join("")}</div>`).join("");
const roupaPicker = () => !look() ? "" : `<h2>Roupas</h2>
  <p class="muted small">Combine as peças como quiser. É só visual: não muda nada na partida.${ARTE_PRONTA.has(look()) ? "" : " A arte das roupas deste personagem ainda está em produção: a escolha fica salva e aparece no palco quando ficar pronta."}</p>
  ${roupaBotoes(roupa(), (id) => possui(me(), id))}`;
const cenario = () => cenarioValido(me()?.cenario);
const cenarioPicker = () => `<h2>Cenário do painel</h2><p class="muted small">Onde o seu civil espera a próxima partida. Só visual.</p>
  <div class="row">${CENARIOS.map(([id, label]) => `<button class="btn ghost small" data-action="cenario" data-id="${id}" aria-pressed="${id === cenario()}">${label}</button>`).join("")}</div>`;
// Demonstração: as skins compradas ficariam em me().skins. Na versão real, o inventário vem do banco e é o mesmo que o app lê (PROGRESSAO §2 e §7).
const mySkins = () => {
  const base = LOOKS.find(([id]) => id === look());
  const cards = [...(base ? [[base[0], `${base[1]} (básica)`, `img/civis/${base[0]}-mini.webp`]] : []), ...(me().skins ?? []).map((id) => [id, id, `img/skins/${encodeURIComponent(id)}-mini.webp`])];
  return `${cards.length ? `<div class="look-pick">${cards.map(([id, label, img]) => `<div class="look-opt" aria-current="${id === (me().skinEquipada ?? look())}"><img src="${img}" alt="" loading="lazy"><span>${esc(label)}</span></div>`).join("")}</div>`
    : `<p>Escolha a aparência do seu civil em <a href="/painel/perfil" data-link>Perfil</a>.</p>`}
    <p class="muted small">Skins são só visuais: não mudam nada na partida (D-13). Compras são feitas só aqui no site e aparecem no app, na mesma conta.</p>
    <a class="btn small" href="/loja" data-link>Obter skins</a>`;
};

// Mesma lista, na mesma ordem, do app. "view" devolve o conteúdo real já existente; nada fictício.
const SECTIONS = [
  { id: "perfil", label: "Perfil", view: () => `<div class="row profile-head">${avatar(me().avatar, 72)}<div><h2 style="margin:0">${esc(me().name)}</h2>
      <p class="muted small" style="margin:4px 0 0">No arquivo desde ${new Date(me().joined).toLocaleDateString("pt-BR")}</p></div></div>${lookPicker()}${roupaPicker()}${cenarioPicker()}${profileAvatar()}` },
  { id: "estatisticas", label: "Estatísticas", view: () => profileStats() },
  { id: "ranking", label: "Ranking", view: () => panelView(rankingsPage) },
  { id: "conquistas", label: "Conquistas", view: () => profileAchievements() },
  { id: "inventario", label: "Inventário", view: () => `<p class="small">Monstros desbloqueados: <b>${me().unlocked.length}</b> · <a href="/painel/monstros" data-link>ver em Meus Monstros</a></p>
      <h3>Biblioteca do Arquivo</h3>${panelView(libraryPage)}` },
  { id: "monstros", label: "Meus Monstros", view: () => panelView(myMonstersPage) },
  { id: "skins", label: "Minhas Skins", view: mySkins },
  { id: "config", label: "Configurações", view: () => `<h3>Som</h3>${soundControl()}
      <h3 style="margin-top:22px">Conta</h3><div class="row"><a class="btn ghost small" href="/" data-link>Voltar ao site</a><button class="btn small" data-action="signout">Sair da conta</button></div>` },
];

// Silhueta neutra e provisória (decisão do proprietário): substituída pelo personagem ou Monstro escolhido quando o design for aprovado.
const FIGURE = `<svg class="pn-figure" viewBox="0 0 200 420" aria-hidden="true" focusable="false">
  <defs><linearGradient id="pn-fig" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3028"/><stop offset=".55" stop-color="#1c1611"/><stop offset="1" stop-color="#120d0a" stop-opacity=".15"/></linearGradient>
    <radialGradient id="pn-face" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#030202"/><stop offset="1" stop-color="#0d0a08"/></radialGradient></defs>
  <path fill="url(#pn-fig)" stroke="rgba(100,73,47,.35)" stroke-width="1" d="M100 12C80 14 66 30 62 54c-4 20-2 38 4 50-20 8-32 22-36 46l-8 100c-1 10 6 13 10 6l2-12 3 16c1 4 4 4 5 0l1-14 2 12c1 4 4 4 5 0l-1-20 1-60-6 130-8 88 18-14 14 16 16-18 16 16 14-18 14 16 16-18 14 14-8-88-6-130 1 60-1 20c1 4 4 4 5 0l2-12 1 14c1 4 4 4 5 0l3-16 2 12c4 7 11 4 10-6l-8-100c-4-24-16-38-36-46 6-12 8-30 4-50-4-24-18-40-38-42z"/>
  <path fill="url(#pn-face)" d="M100 40c-15 0-25 14-25 32 0 17 10 30 25 30s25-13 25-30c0-18-10-32-25-32z"/>
  <ellipse cx="91" cy="70" rx="2.6" ry="1.3" fill="#d9ccb2" opacity=".6"/><ellipse cx="109" cy="70" rx="2.6" ry="1.3" fill="#d9ccb2" opacity=".6"/></svg>`;

export function renderPanel(app, path) {
  const p = me();
  if (!p) {
    toast("Entre na sua conta para abrir o painel.");
    navigate("/conta");
    return;
  }
  const id = path.split("/")[2] ?? "";
  const sec = SECTIONS.find((s) => s.id === id);
  app.innerHTML = `<div class="pn${sec ? " pn-open" : ""}">
    <div class="pn-scene" aria-hidden="true">${cenarioHtml(cenario())}</div>
    <aside class="pn-side">
      <a class="pn-logo" href="/" data-link aria-label="PSICOSE: voltar ao site"><img src="${BRAND.logoImage}" alt=""></a>
      <p class="pn-who">${esc(p.name)}</p>
      <nav class="pn-menu" aria-label="Painel">${SECTIONS.map((s) => `<a class="pn-item" href="/painel/${s.id}" data-link${s === sec ? ' aria-current="page"' : ""}><span class="pn-medal">${icon(s.id)}</span><span class="pn-label">${s.label}</span></a>`).join("")}</nav>
    </aside>
    <div class="pn-top">
      <a class="pn-icon" href="/sobre" data-link title="Como jogar" aria-label="Como jogar">${icon("ajuda")}</a>
      <a class="pn-icon" href="/dicas" data-link title="Manual e dicas" aria-label="Manual e dicas">${icon("manual")}</a>
      <a class="pn-icon" href="/painel/config" data-link title="Som" aria-label="Som">${icon("som")}</a>
    </div>
    <div class="pn-stage">${look() ? figuraHtml(look(), roupa()) : FIGURE}</div>
    ${look() || sec ? "" : `<a class="btn small pn-choose" href="/painel/perfil" data-link>Escolher aparência</a>`}
    ${sec ? `<section class="pn-sheet" aria-labelledby="pn-title"><header><h1 id="pn-title">${sec.label}</h1><a class="pn-close" href="/painel" data-link aria-label="Fechar">×</a></header><div class="pn-body">${sec.view()}</div></section>` : ""}
    <button class="pn-play" data-action="panel-play"><span>Jogar</span></button>
  </div>`;
  document.title = `${sec ? sec.label + " · " : ""}Painel · PSICOSE`;
  animarPalco();
}

export const panelActions = {
  async aparencia(el) {
    if (!LOOKS.some(([id]) => id === el.dataset.id) || (look() && look()[0] !== el.dataset.id[0])) return; // só troca dentro do mesmo tipo
    const err = await salvarAparencia(el.dataset.id); // grava no banco: o app e a partida passam a usar a mesma aparência
    if (err) return toast(err);
    me().aparencia = el.dataset.id;
    db.save();
    rerender();
  },
  roupa(el) { const { vaga, id } = el.dataset; const nova = roupaValida({ ...roupa(), [vaga]: id }, me()); if (nova[vaga] !== id) return; me().roupa = nova; if (db.save()) rerender(); },
  cenario(el) { if (!CENARIOS.some(([id]) => id === el.dataset.id)) return; me().cenario = el.dataset.id; if (db.save()) rerender(); },
  // shortcut: partidas só no app Android por enquanto; ligar aqui o fluxo de jogo quando houver o cliente no navegador.
  "panel-play"() { toast("Jogar pelo navegador está em desenvolvimento. Por enquanto, as partidas acontecem no app Android."); },
};
