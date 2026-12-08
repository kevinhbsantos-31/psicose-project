// Palco animado do painel: cenário de fundo + personagem respirando, piscando e olhando de lado, com névoa, poeira e frio.
// Só visual. Sem dependências. Respeita "efeitos desligados" (body.no-fx) e prefers-reduced-motion.

import { camadas } from "./roupas.js";

export const CENARIOS = [["casa", "Casa abandonada"], ["cidade", "Centro da cidade"], ["porao", "Porão"], ["mata", "Mata"], ["rodovia", "Rodovia"]];
// Luz de cada cenário: posição e cor da fonte, se tremula, densidade da névoa.
const LUZ = {
  casa: { x: "28%", y: "40%", c: "rgba(255,185,110,.6)", pisca: true, nevoa: .25 },
  cidade: { x: "70%", y: "25%", c: "rgba(255,200,140,.5)", pisca: true, nevoa: .45 },
  porao: { x: "50%", y: "12%", c: "rgba(240,190,120,.5)", pisca: true, nevoa: .3 },
  mata: { x: "70%", y: "18%", c: "rgba(190,70,60,.45)", pisca: false, nevoa: .65, lua: true, olhos: true },
  rodovia: { x: "55%", y: "30%", c: "rgba(220,210,190,.4)", pisca: false, nevoa: .75 },
};
// Aparências com quadros de piscar e olhar de lado (as outras só respiram). boca: % do recorte, para o sopro de frio.
// Vazio até os quadros existirem em img/civis/anim/ (<look>-base/-piscar/-olhar.webp): apontar para arquivos ausentes deixava m1 e f2 invisíveis.
// Medidas da boca já calculadas, para quando os quadros forem produzidos: m1 [32.1, 23.8], f2 [39.6, 21.1].
const QUADROS = {};

export const cenarioValido = (id) => (CENARIOS.some(([c]) => c === id) ? id : "casa");

const nevoa = (cls, seed, freq) => `<div class="pc-fog ${cls}"><svg aria-hidden="true"><filter id="pcf${seed}"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${seed}"/>
  <feColorMatrix values="0 0 0 0 .8  0 0 0 0 .8  0 0 0 0 .83  0 0 0 1.5 -.58"/></filter><rect width="100%" height="100%" filter="url(#pcf${seed})"/></svg></div>`;

/** Fundo do painel (fica atrás do menu). */
export function cenarioHtml(id) {
  const l = LUZ[id];
  return `<div class="pc" style="--lx:${l.x};--ly:${l.y};--lc:${l.c};--fog:${l.nevoa}">
    <img class="pc-bg" src="img/cenarios/${id}.webp" alt="">
    ${l.lua ? '<div class="pc-moon"></div>' : ""}${l.olhos ? '<div class="pc-eyes"></div>' : ""}
    ${nevoa("pc-high", 3, ".004 .012")}
    <div class="pc-light${l.pisca ? " pc-flicker" : ""}"></div><div class="pc-cold"></div><div class="pc-shade"></div>
    ${nevoa("pc-low", 8, ".003 .02")}<canvas class="pc-dust"></canvas></div>`;
}

/** Personagem: quadros empilhados com o mesmo recorte; só a opacidade troca. Com roupa (D-73) e arte pronta: corpo + calça + tronco. */
export function figuraHtml(look, roupa) {
  const c = roupa && camadas(look, roupa);
  if (c) return `<div class="pc-fig"><div class="pc-body">${c.map((src, i) => `<img class="pn-figure pn-civil${i ? " pc-camada" : ""}" src="${src}" alt="">`).join("")}</div></div>`;
  const q = QUADROS[look];
  if (!q) return `<div class="pc-fig"><div class="pc-body"><img class="pn-figure pn-civil" src="img/civis/${look}.webp" alt=""></div></div>`;
  return `<div class="pc-fig"><div class="pc-body">${["base", "piscar", "olhar"].map((f) =>
    `<img class="pn-figure pn-civil pc-${f}" src="img/civis/anim/${look}-${f}.webp" alt="">`).join("")}</div>
    <div class="pc-puff" style="left:${q.boca[0]}%;top:${q.boca[1]}%"></div></div>`;
}

const quieto = () => document.body.classList.contains("no-fx") || matchMedia("(prefers-reduced-motion: reduce)").matches;
const rnd = (a, b) => a + Math.random() * (b - a);
const pulso = (el, cls, ms) => { el?.classList.add(cls); setTimeout(() => el?.classList.remove(cls), ms); };

let ligado = false;
/** Chamar depois de cada render do painel. Os relógios rodam uma vez só e agem no palco que estiver na tela. */
export function animarPalco() {
  poeira();
  if (ligado) return;
  ligado = true;
  const corpo = () => (quieto() ? null : document.querySelector(".pc-body"));
  const ciclo = (fn, a, b) => { const go = () => { fn(); setTimeout(go, rnd(a, b)); }; setTimeout(go, rnd(a, b)); };
  ciclo(() => { const c = corpo(); pulso(c, "pc-blink", 130); if (Math.random() < .2) setTimeout(() => pulso(corpo(), "pc-blink", 120), 260); }, 2500, 6000);
  ciclo(() => { const d = rnd(1200, 2400); pulso(corpo(), "pc-look", d); }, 7000, 13000);
  ciclo(() => pulso(corpo(), "pc-shiver", 460), 12000, 22000);
  setInterval(() => { const p = !quieto() && document.querySelector(".pc-puff"); if (p) { p.classList.remove("go"); void p.offsetWidth; p.classList.add("go"); } }, 4600);
  ciclo(() => {
    const box = !quieto() && document.querySelector(".pc-eyes"); if (!box) return;
    const x = rnd(6, 94), y = rnd(30, 62); if (Math.abs(x - 62) < 14) return; // longe do personagem
    const par = document.createElement("i"); par.style.cssText = `left:${x}%;top:${y}%`; box.append(par);
    requestAnimationFrame(() => par.classList.add("on"));
    setTimeout(() => { par.classList.remove("on"); setTimeout(() => par.remove(), 1300); }, rnd(1500, 4000));
  }, 1800, 4500);
}

// Poeira suspensa: o laço para sozinho quando o canvas sai da tela.
let poeiraViva = null;
function poeira() {
  const c = document.querySelector(".pc-dust");
  if (!c || c === poeiraViva) return;
  poeiraViva = c;
  const x = c.getContext("2d");
  const P = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.4 + .3, vx: (Math.random() - .5) * 6, vy: (Math.random() - .3) * 4, p: Math.random() * 6 }));
  let t0 = performance.now();
  const frame = (now) => {
    if (!c.isConnected) { if (poeiraViva === c) poeiraViva = null; return; }
    if (c.width !== c.clientWidth || c.height !== c.clientHeight) { c.width = c.clientWidth; c.height = c.clientHeight; }
    const dt = Math.min((now - t0) / 1000, .1), W = c.width, H = c.height; t0 = now;
    x.clearRect(0, 0, W, H);
    for (const d of P) {
      if (!quieto()) { d.x = (d.x + ((d.vx + Math.sin(now / 1700 + d.p) * 3) * dt) / W + 1) % 1; d.y = (d.y + ((d.vy + Math.cos(now / 2300 + d.p) * 2) * dt) / H + 1) % 1; }
      x.fillStyle = `rgba(235,225,210,${.06 + .22 * Math.abs(Math.sin(now / 900 + d.p))})`; x.beginPath(); x.arc(d.x * W, d.y * H, d.r, 0, 7); x.fill();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
