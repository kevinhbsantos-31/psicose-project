// Área do afiliado e Pagamentos de Afiliados — PRÉVIA (F0). Regras reais em packages/finance (cópia gerada em js/lib/finance.js).
// shortcut: vendas fictícias geradas no navegador e pagamentos guardados no localStorage; na F4/F5 os dados vêm do Supabase
// e todo cálculo roda no servidor (o navegador nunca é fonte de valores financeiros).
import { db, esc, money, navigate, rerender, slugify, toast } from "./app.js";
import { closeDialog, openDialog, refresh } from "./admin.js";
import * as F from "./lib/finance.js";

const S = () => db.get();
const brl = (c) => money(c / 100);
const dt = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");
const sat = (ymd) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("pt-BR");
const hold = () => S().settings.holdDays ?? 7; // provisório: carência pendente de decisão do proprietário
const DEMO = `<span class="demo">DEMONSTRAÇÃO</span>`;
const STATUS_TAG = { pendente: "", liberada: "ok", paga: "ok", estornada: "red" };

/* ---------- Dados fictícios determinísticos (só para visualizar as telas) ---------- */
const DEMO_AFFS = [
  { id: "demo-1", userId: "u-demo-1", name: "Afiliado fictício 01", code: "PSI7K2QX", status: "ativo" },
  { id: "demo-2", userId: "u-demo-2", name: "Afiliado fictício 02", code: "VHS9M4TR", status: "ativo" },
];
const ITEMS = [["Documento: Ajuda Aqui", 490], ["Coleção: Arquivo completo", 3490], ["Avatar \"Fita gasta\"", 790], ["Insígnia \"Sobrevivente\"", 490], ["Caixa de arquivos", 2490]];
const DAY = 86_400_000;
function demoSales() {
  const n = new Date(), base = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 15);
  return Array.from({ length: 24 }, (_, i) => {
    const aff = DEMO_AFFS[i % 3 === 2 ? 1 : 0], [product, gross] = ITEMS[(i * 7) % ITEMS.length], ago = (i * 37) % 40;
    const created = new Date(base - ago * DAY), discount = i % 6 === 0 ? Math.round(gross * 0.1) : 0;
    const status = ago < 2 ? "pendente" : i % 11 === 5 ? "reembolsada" : "liquidada";
    return { id: `demo-v${i + 1}`, affiliateId: aff.id, buyer: `c${((i * 5) % 9) + 1}`, product, createdAt: created.toISOString(), grossCents: gross,
      discountCents: discount, feeCents: Math.round((gross - discount) * 0.04), otherDeductions: [], status,
      settledAt: status === "pendente" ? undefined : new Date(created.getTime() + 2 * DAY).toISOString() };
  });
}
const affiliates = () => [...DEMO_AFFS, ...S().affiliates.filter((a) => a.code).map((a) => ({ id: `app-${a.id}`, userId: `app-${a.id}`, name: a.name, code: a.code, status: a.status === "aprovado" ? "ativo" : "suspenso" }))];
const affName = (id) => affiliates().find((a) => a.id === id)?.name ?? id;
const payouts = () => (S().affPayouts ??= []);
const referrals = (affId) => {
  const buyers = [...new Set(demoSales().filter((s) => s.affiliateId === affId).map((s) => s.buyer))];
  return [...buyers, ...["n1", "n2", "n3"].map((x) => `${affId}-${x}`)].map((b, i) => ({ id: b, label: `Cliente ***${String(i + 1).padStart(2, "0")}`, joined: new Date(Date.now() - (45 - i * 3) * DAY).toISOString() }));
};
export const referralLink = (code, campaign) => `${location.origin}${location.pathname}#/r/${code}${campaign ? `/${campaign}` : ""}`;
// D-60: campanhas (links com nome) e cupons (o afiliado pede; só o administrador cria ou aprova). Prévia no localStorage.
const campaigns = () => (S().affCampaigns ??= []);
const couponRequests = () => (S().couponRequests ??= []);
const coupons = () => (S().coupons ??= []);
const newCouponCode = () => { let c; do c = F.referralCode(Math.random); while (coupons().some((x) => x.code === c)); return c; };
const pct = (n) => `${n}%`;
const intIn = (el, min, max) => { const n = Number(el.value); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
export function onAffiliateApproved(a) {
  if (!a.code) a.code = F.referralCode(Math.random); // código gerado uma vez, na aprovação
}

/* ---------- Área do afiliado (#/afiliado) ---------- */
let tab = "painel";
const TABS = [["painel", "Painel"], ["link", "Meu link"], ["campanhas", "Campanhas"], ["cupons", "Cupons"], ["indicacoes", "Minhas indicações"], ["vendas", "Minhas vendas"], ["comissoes", "Minhas comissões"], ["pagamentos", "Meus pagamentos"]];
const kpi = (l, v) => `<div class="card kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`;
export function affiliatePage() {
  if (!S().profile) return `<section class="section"><div class="wrap"><h1>Área do afiliado</h1><p>Entre na sua conta para acessar.</p><a class="btn" href="/conta" data-link>Entrar</a></div></section>`;
  const aff = DEMO_AFFS[0], now = new Date(), sales = demoSales().filter((s) => s.affiliateId === aff.id), pays = payouts().filter((p) => p.affiliateId === aff.id);
  const sum = F.affiliateSummary(sales, aff.id, now, hold(), pays), refs = referrals(aff.id), buyers = new Set(sales.map((s) => s.buyer));
  const next = F.payoutSaturday(now), nextCents = F.buildCycle(sales, next, hold(), pays).totalCents;
  const comm = (s) => F.commissionOf(s, now, hold(), pays);
  const body = {
    painel: `<div class="kpis">${kpi("Cadastros pelo seu link", refs.length)}${kpi("Clientes que compraram", buyers.size)}${kpi("Vendas", sum.salesCount)}${kpi("Valor das vendas", brl(sum.paidCents))}
      ${kpi("Valor líquido", brl(sum.netCents))}${kpi("Comissão acumulada", brl(sum.accruedCents))}${kpi("Pendente", brl(sum.pendente))}${kpi("Liberada", brl(sum.liberada))}${kpi("Recebida", brl(sum.paga))}${kpi(`Próximo pagamento (${sat(next)})`, brl(nextCents))}</div>`,
    link: `<div class="card"><label for="ref-link">Seu link exclusivo</label><div class="row" style="flex-wrap:nowrap"><input id="ref-link" readonly value="${esc(referralLink(aff.code))}"><button class="btn small" data-action="copy-ref">Copiar</button></div>
      <p class="small">Código de indicação: <b class="mono">${aff.code}</b></p></div>
      <div class="kpis" style="margin-top:14px">${kpi("Cadastros", refs.length)}${kpi("Vendas geradas", sum.salesCount)}${kpi("Conversão em compradores", `${Math.round((buyers.size / refs.length) * 100)}%`)}</div>`,
    campanhas: `<form data-form="campaign" class="card form-grid"><div style="grid-column:1/-1"><label for="cp-n">Nome da campanha</label>
        <input id="cp-n" name="name" required maxlength="40" placeholder="Ex.: vídeo do YouTube de novembro"></div>
        <p class="small muted" style="grid-column:1/-1">Cada campanha ganha um link próprio. Quem se cadastra por ele continua sendo seu indicado, com a mesma comissão; a campanha só mostra de onde a pessoa veio.</p>
        <div><button class="btn">Criar campanha</button></div></form>
      ${table(["Campanha", "Link", "Criada em", "Cadastros", "Vendas"], campaigns().filter((c) => c.affId === aff.id).map((c) => [esc(c.name),
        `<span class="mono small" style="word-break:break-all">${esc(referralLink(aff.code, c.slug))}</span> <button class="btn small" data-action="copy-camp" data-url="${esc(referralLink(aff.code, c.slug))}" aria-label="Copiar o link da campanha ${esc(c.name)}">Copiar</button>`,
        dt(c.at), 0, 0]), true)}
      <p class="small muted">Prévia: a contagem de cadastros e vendas por campanha começa na versão com servidor.</p>`,
    cupons: `<form data-form="coupon-request" class="card form-grid">
        <div><label for="cr-d">Desconto (%)</label><input id="cr-d" name="discount" type="number" min="1" max="100" step="1" required></div>
        <div><label for="cr-q">Quantidade de usos</label><input id="cr-q" name="qty" type="number" min="1" max="100000" step="1" required></div>
        <div style="grid-column:1/-1"><label for="cr-m">Para que é o cupom (opcional)</label><input id="cr-m" name="note" maxlength="120" placeholder="Ex.: sorteio na live de sexta"></div>
        <p class="small muted" style="grid-column:1/-1">Você faz o pedido; o administrador aprova (pode ajustar o desconto e a quantidade) ou recusa. Só o administrador cria cupons (D-60).</p>
        <div><button class="btn">Pedir cupom</button></div></form>
      <h3 style="margin-top:18px">Meus pedidos</h3>
      ${table(["Pedido em", "Desconto", "Usos", "Motivo", "Situação", "Cupom"], couponRequests().filter((r) => r.affId === aff.id).map((r) => {
        const c = coupons().find((x) => x.id === r.couponId);
        return [dt(r.at), pct(r.discount), r.qty, r.note ? esc(r.note) : "—", `<span class="tag ${r.status === "aprovado" ? "ok" : r.status === "recusado" ? "red" : ""}">${r.status}</span>`,
          c ? `<b class="mono">${esc(c.code)}</b> · ${pct(c.discount)} · ${c.used}/${c.qty} usos${c.active ? "" : " · inativo"}` : "—"];
      }), true)}`,
    indicacoes: table(["Cliente", "Cadastro", "Situação", "Compras", "Vendas elegíveis", "Comissão gerada"], refs.map((r) => {
      const mine = sales.filter((s) => s.buyer === r.id && s.status !== "reembolsada"), c = mine.reduce((t, s) => t + F.statement(s).commissionCents, 0);
      return [r.label, dt(r.joined), "Ativa", mine.length, brl(mine.reduce((t, s) => t + F.statement(s).paidCents, 0)), brl(c)];
    })),
    vendas: table(["Data", "Produto", "Valor pago", "Deduções", "Líquido", "Comissão 50%", "Situação"], sales.map((s) => {
      const st = F.statement(s), c = comm(s);
      return [dt(s.createdAt), esc(s.product), brl(st.paidCents), brl(st.paidCents - st.netCents), brl(st.netCents), brl(st.commissionCents), `<span class="tag ${STATUS_TAG[c.status]}">${c.status}</span>`];
    }), true),
    comissoes: `<div class="kpis">${["pendente", "liberada", "paga", "estornada"].map((k) => kpi(k[0].toUpperCase() + k.slice(1), brl(sum[k]))).join("")}</div>
      ${table(["Venda", "Valor", "Situação", "Liberação"], sales.map((s) => { const c = comm(s); return [dt(s.createdAt), brl(c.cents), `<span class="tag ${STATUS_TAG[c.status]}">${c.status}</span>`, c.availableAt ? dt(c.availableAt) : "—"]; }), true)}
      <p class="small muted">Pendente: aguardando liquidação ou carência. Liberada: entra no próximo sábado. Paga: transferência confirmada. Estornada: reembolso, cancelamento ou chargeback.</p>`,
    pagamentos: `<p>Próximo sábado de pagamento: <b>${sat(next)}</b> · previsto ${brl(nextCents)}</p>
      ${pays.length ? table(["Pago em", "Sábado de referência", "Valor", "Identificação", "Comprovante"], pays.map((p) => [dt(p.paidAt), sat(p.cycle), brl(p.cents), esc(p.reference), p.receipt ? esc(p.receipt) : "—"])) : '<p class="muted">Nenhum pagamento recebido ainda.</p>'}`,
  }[tab];
  return `<section class="section"><div class="wrap">
    <p class="kicker">Programa de afiliados ${DEMO}</p><h1>Área do afiliado</h1>
    <p class="notice small">Prévia com dados <b>fictícios</b> do "${esc(aff.name)}". Com o Supabase do PSICOSE, cada afiliado verá somente os próprios dados, calculados no servidor. Comissão: 50% do valor líquido recebido em cada compra dos seus indicados, para sempre (D-41). Pagamentos aos sábados (D-42).</p>
    <div class="tabs" role="tablist">${TABS.map(([id, l]) => `<button role="tab" aria-selected="${id === tab}" data-action="afftab" data-id="${id}">${l}</button>`).join("")}</div>
    ${body}</div></section>`;
}
function table(cols, rows, newestFirst = false) {
  const r = newestFirst ? [...rows].reverse() : rows;
  return `<div class="table-wrap"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${
    r.length ? r.map((row) => `<tr>${row.map((v) => `<td>${v}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${cols.length}" class="muted">Nada registrado.</td></tr>`
  }</tbody></table></div>`;
}

/* ---------- Convite (#/r/CODIGO): guarda o código até o cadastro ---------- */
export function referralPage(code, campaign) {
  const a = affiliates().find((x) => x.code === code.toUpperCase() && x.status === "ativo");
  try {
    if (a) sessionStorage.setItem("psicose.ref", a.code);
    if (a && campaign) sessionStorage.setItem("psicose.ref_campanha", campaign);
    else sessionStorage.removeItem("psicose.ref_campanha");
  } catch {}
  return `<section class="section"><div class="wrap auth"><div class="card auth-card">
    <h1 class="auth-title">${a ? "Você foi convidado." : "Convite inválido."}</h1>
    <p>${a ? "Se tem coragem, atravesse a porta. Seu lugar neste mundo está esperando." : "Este link não existe ou foi desativado."}</p>
    <a class="btn" href="/conta/cadastro" data-link>Criar conta</a></div>
    <p class="notice small">${DEMO} Na versão real, o vínculo com quem indicou é gravado no banco no momento do cadastro e nunca muda.</p></div></section>`;
}
/** Chamado ao criar a conta de demonstração: aplica a regra de atribuição vitalícia. */
export function attachReferral(profile) {
  let code = null, campaign = null;
  try {
    code = sessionStorage.getItem("psicose.ref");
    campaign = sessionStorage.getItem("psicose.ref_campanha");
    sessionStorage.removeItem("psicose.ref");
    sessionStorage.removeItem("psicose.ref_campanha");
  } catch {}
  if (!code) return;
  const r = F.attribute({ id: "visitante", createdAt: new Date().toISOString(), referredBy: profile.referredBy ?? null }, code, affiliates());
  if (r.ok) {
    profile.referredBy = r.affiliateId;
    if (campaign) profile.referredCampaign = campaign; // só registra a origem; não muda o vínculo nem a comissão
  }
}

/* ---------- Painel: Pagamentos de Afiliados ---------- */
let cycleDate = null;
export function payoutsAdmin() {
  const now = new Date(), next = F.payoutSaturday(now);
  cycleDate ??= next;
  const sales = demoSales(), c = F.buildCycle(sales, cycleDate, hold(), payouts());
  const history = [...new Set(payouts().map((p) => p.cycle))].sort().reverse();
  const saturdays = [0, 1, 2, 3].map((k) => F.payoutSaturday(new Date(Date.parse(`${next}T12:00:00Z`) - (k + 1) * 7 * DAY)));
  return `<div class="admin-top"><h1 style="margin:0">Pagamentos de Afiliados</h1>${DEMO}</div>
  <p class="muted small">Comissões liberadas até sexta 23:59 (Brasília) entram no sábado. Carência atual: <b>${hold()} dias</b> (provisória, aguarda decisão). Nada é marcado como pago sem o registro do administrador. Vendas fictícias.</p>
  <div class="row" style="margin-bottom:14px"><label for="cy" style="margin:0">Sábado</label><select id="cy" data-input="cycle" style="max-width:200px">
    ${[next, ...saturdays].map((d) => `<option value="${d}"${d === cycleDate ? " selected" : ""}>${sat(d)}${d === next ? " (próximo)" : ""}</option>`).join("")}</select></div>
  <div class="kpis">${kpi("Total a pagar neste sábado", brl(c.totalCents))}${kpi("Afiliados com valor liberado", c.lines.length)}${kpi("Divergências", c.divergences.length)}</div>
  ${table(["Afiliado", "Vendas", "Valor liberado", ""], c.lines.map((l) => [esc(affName(l.affiliateId)), l.saleIds.length, brl(l.cents),
    `<button class="btn ghost small" data-action="py-detail" data-id="${l.affiliateId}">Demonstrativo</button> <button class="btn small" data-action="py-pay" data-id="${l.affiliateId}">Registrar pagamento</button>`]))}
  ${c.divergences.length ? `<h3 style="margin-top:18px">Divergências</h3><p class="small muted">Comissões já pagas cujas vendas foram estornadas depois. O tratamento (descontar dos próximos pagamentos ou não) aguarda decisão.</p>
    ${table(["Afiliado", "Venda", "Valor"], c.divergences.map((d) => [esc(affName(d.affiliateId)), d.saleId, brl(d.cents)]))}` : ""}
  <h3 style="margin-top:22px">Resumo semanal</h3>
  ${table(["Sábado", "Afiliados pagos", "Total pago", "Ainda pendente", "Não receberam"], history.map((d) => {
    const ps = payouts().filter((p) => p.cycle === d), open = F.buildCycle(sales, d, hold(), payouts());
    return [sat(d), ps.length, brl(ps.reduce((t, p) => t + p.cents, 0)), brl(open.totalCents), open.lines.map((l) => esc(affName(l.affiliateId))).join(", ") || "—"];
  }))}
  <h3 style="margin-top:22px">Pagamentos registrados</h3>
  ${table(["Pago em", "Afiliado", "Sábado", "Valor", "Referência", "Comprovante"], payouts().map((p) => [dt(p.paidAt), esc(affName(p.affiliateId)), sat(p.cycle), brl(p.cents), esc(p.reference), p.receipt ? esc(p.receipt) : "—"]), true)}`;
}
/* ---------- Painel: Cupons (D-60) ---------- */
export function couponsAdmin() {
  const pend = couponRequests().filter((r) => r.status === "pendente");
  return `<div class="admin-top"><h1 style="margin:0">Cupons</h1>${DEMO}<button class="btn small" data-action="cp-new">Novo cupom</button></div>
  <p class="muted small">Afiliados pedem cupons; só o administrador cria ou aprova. O desconto passa a valer nas compras quando a loja real (pagamentos) existir.</p>
  <h3>Pedidos pendentes</h3>
  ${table(["Afiliado", "Pedido em", "Desconto", "Usos", "Motivo", ""], pend.map((r) => [esc(affName(r.affId)), dt(r.at), pct(r.discount), r.qty, r.note ? esc(r.note) : "—",
    `<button class="btn small" data-action="cr-approve" data-id="${r.id}">Aprovar</button> <button class="btn ghost small" data-action="cr-reject" data-id="${r.id}">Recusar</button>`]))}
  <h3 style="margin-top:22px">Cupons</h3>
  ${table(["Código", "Desconto", "Usos", "Afiliado", "Criado em", "Situação", ""], coupons().map((c) => [`<b class="mono">${esc(c.code)}</b>`, pct(c.discount), `${c.used}/${c.qty}`,
    c.affId ? esc(affName(c.affId)) : "—", dt(c.at), `<span class="tag ${c.active ? "ok" : "red"}">${c.active ? "ativo" : "inativo"}</span>`,
    `<button class="btn ghost small" data-action="cp-toggle" data-id="${c.id}">${c.active ? "Desativar" : "Ativar"}</button>`]), true)}
  <h3 style="margin-top:22px">Pedidos respondidos</h3>
  ${table(["Afiliado", "Pedido em", "Desconto", "Usos", "Situação"], couponRequests().filter((r) => r.status !== "pendente").map((r) => [esc(affName(r.affId)), dt(r.at), pct(r.discount), r.qty, r.status]), true)}`;
}
const couponForm = ({ requestId = "", affId = "", discount = "", qty = "" } = {}) => `<form data-form="coupon" class="form-grid">
  <input type="hidden" name="req" value="${esc(requestId)}">
  <div><label for="cp-c">Código</label><input id="cp-c" name="code" required maxlength="20" pattern="[A-Za-z0-9]{4,20}" value="${newCouponCode()}" style="text-transform:uppercase"></div>
  <div><label for="cp-a">Afiliado (opcional)</label><select id="cp-a" name="aff"><option value="">Nenhum</option>${affiliates().map((a) => `<option value="${esc(a.id)}"${a.id === affId ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></div>
  <div><label for="cp-d">Desconto (%)</label><input id="cp-d" name="discount" type="number" min="1" max="100" step="1" required value="${discount}"></div>
  <div><label for="cp-q">Quantidade de usos</label><input id="cp-q" name="qty" type="number" min="1" max="100000" step="1" required value="${qty}"></div>
  <div class="row" style="grid-column:1/-1"><button class="btn">${requestId ? "Aprovar e criar cupom" : "Criar cupom"}</button><button type="button" class="btn ghost" data-action="close">Cancelar</button></div></form>`;
const findReq = (el) => couponRequests().find((r) => r.id === el.dataset.id);

const lineOf = (affId) => F.buildCycle(demoSales(), cycleDate, hold(), payouts()).lines.find((l) => l.affiliateId === affId);

export const affiliateActions = {
  afftab(el) { tab = el.dataset.id; rerender(); },
  "copy-camp"(el) {
    navigator.clipboard?.writeText(el.dataset.url).then(() => toast("Link da campanha copiado."), () => toast("Copie o link manualmente."));
  },
  "cp-new"() { openDialog("Novo cupom", couponForm()); },
  "cr-approve"(el) {
    const r = findReq(el);
    openDialog(`Aprovar cupom: ${esc(affName(r.affId))}`, couponForm({ requestId: r.id, affId: r.affId, discount: r.discount, qty: r.qty }));
  },
  "cr-reject"(el) {
    const r = findReq(el);
    if (!confirm("Recusar este pedido de cupom?")) return;
    Object.assign(r, { status: "recusado", answeredAt: new Date().toISOString() });
    if (db.save()) { refresh(); toast("Pedido recusado."); }
  },
  "cp-toggle"(el) {
    const c = coupons().find((x) => x.id === el.dataset.id);
    c.active = !c.active;
    if (db.save()) { refresh(); toast(c.active ? "Cupom ativado." : "Cupom desativado."); }
  },
  "copy-ref"() {
    const v = document.getElementById("ref-link").value;
    navigator.clipboard?.writeText(v).then(() => toast("Link copiado."), () => toast("Copie o link manualmente."));
  },
  "py-detail"(el) {
    const l = lineOf(el.dataset.id), sales = demoSales().filter((s) => l.saleIds.includes(s.id));
    openDialog(`Demonstrativo: ${esc(affName(l.affiliateId))}`, table(["Venda", "Produto", "Pago", "Taxa", "Líquido", "Comissão"], sales.map((s) => {
      const st = F.statement(s);
      return [dt(s.createdAt), esc(s.product), brl(st.paidCents), brl(st.paidCents - st.netCents), brl(st.netCents), brl(st.commissionCents)];
    })) + `<p><b>Total: ${brl(l.cents)}</b> · comissão = 50% do líquido (D-41)</p>`);
  },
  "py-pay"(el) {
    const l = lineOf(el.dataset.id);
    openDialog(`Registrar pagamento: ${esc(affName(l.affiliateId))}`, `<form data-form="payout" class="form-grid"><input type="hidden" name="aff" value="${esc(l.affiliateId)}">
      <div><label for="py-d">Data da transferência</label><input id="py-d" name="date" type="date" required value="${new Date().toISOString().slice(0, 10)}"></div>
      <div><label for="py-v">Valor transferido (R$)</label><input id="py-v" name="value" type="number" min="0.01" step="0.01" required value="${(l.cents / 100).toFixed(2)}"></div>
      <div style="grid-column:1/-1"><label for="py-r">Referência da transferência</label><input id="py-r" name="ref" required maxlength="80" placeholder="ID do PIX ou da transferência"></div>
      <div style="grid-column:1/-1"><label for="py-f">Comprovante (nome do arquivo; o envio real fica para a versão com servidor)</label><input id="py-f" name="receipt" type="file" accept="image/*,application/pdf"></div>
      <p class="small muted" style="grid-column:1/-1">Confirme só depois de a transferência ter sido feita de verdade.</p>
      <div class="row" style="grid-column:1/-1"><button class="btn">Confirmar pagamento realizado</button><button type="button" class="btn ghost" data-action="close">Cancelar</button></div></form>`);
  },
};
export const affiliateForms = {
  campaign(f) {
    const aff = DEMO_AFFS[0], name = f.elements.name.value.trim(), slug = slugify(name).slice(0, 40);
    if (!slug) return toast("Use letras ou números no nome da campanha.");
    if (campaigns().some((c) => c.affId === aff.id && c.slug === slug)) return toast("Você já tem uma campanha com esse nome.");
    campaigns().push({ id: `cp-${Date.now()}`, affId: aff.id, name, slug, at: new Date().toISOString() });
    if (db.save()) { rerender(); toast("Campanha criada. Copie o link e divulgue."); }
  },
  "coupon-request"(f) {
    const discount = intIn(f.elements.discount, 1, 100), qty = intIn(f.elements.qty, 1, 100000);
    if (discount === null || qty === null) return toast("Confira o desconto (1 a 100%) e a quantidade.");
    couponRequests().push({ id: `cr-${Date.now()}`, affId: DEMO_AFFS[0].id, discount, qty, note: f.elements.note.value.trim(), status: "pendente", at: new Date().toISOString() });
    if (db.save()) { rerender(); toast("Pedido enviado ao administrador."); }
  },
  coupon(f) {
    const code = f.elements.code.value.trim().toUpperCase(), discount = intIn(f.elements.discount, 1, 100), qty = intIn(f.elements.qty, 1, 100000);
    if (!/^[A-Z0-9]{4,20}$/.test(code)) return toast("Código: de 4 a 20 letras ou números.");
    if (coupons().some((c) => c.code === code)) return toast("Já existe um cupom com esse código.");
    if (discount === null || qty === null) return toast("Confira o desconto (1 a 100%) e a quantidade.");
    const c = { id: `cu-${Date.now()}`, code, discount, qty, used: 0, affId: f.elements.aff.value || null, active: true, at: new Date().toISOString() };
    coupons().push(c);
    const r = couponRequests().find((x) => x.id === f.elements.req.value);
    if (r) Object.assign(r, { status: "aprovado", couponId: c.id, answeredAt: c.at });
    if (db.save()) { closeDialog(); refresh(); toast(`Cupom ${code} criado.`); }
  },
  payout(f) {
    const l = lineOf(f.elements.aff.value);
    if (!l) return toast("Nada liberado para este afiliado neste sábado.");
    const cents = Math.round(Number(f.elements.value.value) * 100);
    if (cents !== l.cents && !confirm(`O valor informado difere do liberado (${brl(l.cents)}). Registrar mesmo assim como divergência?`)) return;
    payouts().push({ id: `py-${Date.now()}`, affiliateId: l.affiliateId, cycle: cycleDate, saleIds: l.saleIds, cents, paidAt: new Date(`${f.elements.date.value}T12:00:00Z`).toISOString(),
      reference: f.elements.ref.value.trim(), receipt: f.elements.receipt.files?.[0]?.name ?? "" });
    if (db.save()) { closeDialog(); refresh(); toast("Pagamento registrado. As comissões passaram para \"Paga\"."); }
  },
};
export const affiliateInputs = { cycle(el) { cycleDate = el.value; refresh(); } };
