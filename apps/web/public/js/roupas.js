// Guarda-roupa dos civis (D-73). Peças individuais combináveis: uma camisa + (opcional) uma jaqueta OU um sobretudo + uma calça.
// Catálogo pensado para crescer: cada peça tem categoria, coleção, se é gratuita e, se for variação, a peça de origem.
// Na versão real, o que o jogador possui vem do inventário (tipo 'roupa', PROGRESSAO §2); peças gratuitas todos possuem.

/** cat: camisa | jaqueta | sobretudo | calca. variacaoDe: id da peça-mãe (nova cor/estampa da mesma peça) ou null. */
export const ROUPAS = [
  { id: "camiseta", cat: "camisa", nome: "Camiseta cinza-chumbo", colecao: "basica", gratis: true, variacaoDe: null },
  { id: "flanela", cat: "camisa", nome: "Camisa de flanela xadrez", colecao: "basica", gratis: true, variacaoDe: null },
  { id: "social", cat: "camisa", nome: "Camisa social encardida", colecao: "basica", gratis: true, variacaoDe: null },
  { id: "couro", cat: "jaqueta", nome: "Jaqueta de couro surrada", colecao: "basica", gratis: true, variacaoDe: null },
  { id: "cortavento", cat: "jaqueta", nome: "Corta-vento verde-oliva", colecao: "basica", gratis: true, variacaoDe: null },
  { id: "sobretudo", cat: "sobretudo", nome: "Sobretudo cinza-chumbo", colecao: "basica", gratis: true, variacaoDe: null },
  { id: "jeans", cat: "calca", nome: "Jeans escuro desbotado", colecao: "basica", gratis: true, variacaoDe: null },
  { id: "sarja", cat: "calca", nome: "Calça de sarja", colecao: "basica", gratis: true, variacaoDe: null },
];
// Vaga de cada categoria no corpo. Jaqueta e sobretudo dividem a mesma vaga: nunca os dois juntos.
const VAGA = { camisa: "camisa", jaqueta: "externa", sobretudo: "externa", calca: "calca" };
export const VAGAS = [["camisa", "Camisa"], ["externa", "Jaqueta ou sobretudo"], ["calca", "Calça"]];
export const ROUPA_PADRAO = { camisa: "camiseta", externa: "", calca: "jeans" };

// Personagens cujas camadas já estão em img/roupas/<look>/ (base, calca-<id>, tronco-<camisa>-<externa|nenhuma>).
// shortcut: lista manual; entra aqui só o personagem cujas folhas o proprietário aprovou. Sem arte, o civil aparece como antes.
// 20/11/2026: m1, m3, m4 (1ª rodada) e f2, f3 (2ª) aprovados. m2, f1 e f4 em nova geração.
export const ARTE_PRONTA = new Set(["m1", "m3", "m4", "f2", "f3"]);

export const pecasDaVaga = (vaga) => ROUPAS.filter((r) => VAGA[r.cat] === vaga);
/** Demonstração: peças pagas ficariam em perfil.roupas. Real: inventário do banco, validado no servidor. */
export const possui = (perfil, id) => !!ROUPAS.find((r) => r.id === id && (r.gratis || (perfil?.roupas ?? []).includes(id)));

/** Normaliza o que vem do localStorage/banco: só peças do catálogo, na vaga certa e que o jogador possui. */
export function roupaValida(r, perfil, livre = false) {
  const ok = (vaga, id) => pecasDaVaga(vaga).some((p) => p.id === id) && (livre || possui(perfil, id));
  return {
    camisa: ok("camisa", r?.camisa) ? r.camisa : ROUPA_PADRAO.camisa,
    externa: r?.externa && ok("externa", r.externa) ? r.externa : "",
    calca: ok("calca", r?.calca) ? r.calca : ROUPA_PADRAO.calca,
  };
}

/** Camadas na ordem de desenho (corpo → calça → tronco), ou null se a arte deste personagem ainda não existe. */
export function camadas(look, r) {
  if (!ARTE_PRONTA.has(look)) return null;
  const p = `img/roupas/${look}/`;
  return [`${p}base.webp`, `${p}calca-${r.calca}.webp`, `${p}tronco-${r.camisa}-${r.externa || "nenhuma"}.webp`];
}
