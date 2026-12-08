// Arquivo dos Monstros (D-38, D-69, D-70): um livro por Monstro, com 7 capítulos à venda, cada um mais caro que o anterior.
// Textos em livros-1.js e livros-2.js. Técnicas reais adaptadas ao jogo; nenhuma cria regra (as regras são públicas no manual).
import { BOOKS_1 } from "./livros-1.js";
import { BOOKS_2, PENDING_NOTE } from "./livros-2.js";

export { PENDING_NOTE };
export const DOC_TYPES = {
  diario: "Diário",
  carta: "Carta",
  relatorio: "Relatório",
  manuscrito: "Manuscrito",
  transcricao: "Transcrição",
  registro: "Registro",
  pagina: "Página arrancada",
  confidencial: "Arquivo confidencial",
};
export const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

/* ---------- Preços (D-70) ---------- */
/** Escada do nível 1 de dificuldade, do capítulo I ao VII (aprovada pelo proprietário). */
export const CHAPTER_PRICES = [7.7, 10.9, 14.9, 20.9, 25.9, 33.9, 39.9];
/** Escadas antigas: preços salvos iguais a elas são atualizados no navegador. */
export const OLD_LADDERS = [[4.9, 5.9, 7.9, 9.9, 12.9, 15.9, 19.9], CHAPTER_PRICES];
export const MAX_LEVEL = 5;
/** No nível máximo, o capítulo I custa R$ 9,90 (pedido do proprietário); a escada inteira sobe na mesma proporção. */
const MAX_FACTOR = 9.9 / 7.7;
/** Arredonda para o final ,40 ou ,90 mais próximo. */
export const roundPrice = (v) => Math.round((v - 0.4) * 2) / 2 + 0.4;
export const chapterPrice = (level, chapter) => {
  const base = CHAPTER_PRICES[chapter - 1];
  return level <= 1 ? base : roundPrice(base * (1 + ((level - 1) / (MAX_LEVEL - 1)) * (MAX_FACTOR - 1)));
};
/** Livro completo de um Monstro: soma dos 7 capítulos com 15% de desconto. */
export const BOOK_DISCOUNT = 0.15;
export const bookPrice = (level) => roundPrice(ROMAN.reduce((t, _, i) => t + chapterPrice(level, i + 1), 0) * (1 - BOOK_DISCOUNT));
/** Codex dos Monstros: todos os capítulos de todos os Monstros. */
export const CODEX_PRICE = 1200;

/**
 * Dificuldade de jogar com cada Monstro (1 = mais fácil, 5 = mais difícil). PROPOSTA (D-70): mudar aqui reajusta os preços.
 * Critérios: tamanho da janela, canal exigido, quanto depende de planejamento e o que a vítima precisa fazer.
 */
export const DIFFICULTY = {
  1: 1, // Concordante: concordar em público é reação natural; 35 s
  5: 1, // Delator: acusar faz parte do vocabulário do jogo; isca em qualquer canal
  2: 2, // Contestador: corrigir é natural, mas só no Público; 35 s
  4: 2, // Socorro: qualquer pedido de ajuda, em qualquer chat, a qualquer pessoa; 35 s
  3: 3, // Silencioso: 80 s sem nenhuma ação pública
  6: 3, // Confidente: só no PV com ele; 35 s
  9: 3, // Anfitrião: 25 s, iniciativa da vítima, sem poder escrever
  7: 4, // Eco: 4 repetições exatas da mesma palavra; exige planejamento (sem prazo)
  8: 5, // Reflexo: captura de 3+ ações e mais de 75% de semelhança em 50 s
  10: 5, // Observador: 10 itens diferentes de 30, progressivo
};

/** Id estável: Monstro × 100 + capítulo (101 a 1007). */
export const docId = (monsterId, chapter) => monsterId * 100 + chapter;
export const BOOKS = [...BOOKS_1, ...BOOKS_2];

export const ARCHIVE_DOCS = BOOKS.flatMap((b) =>
  b.chapters.map(([type, title, technique, intro, method, examples, suspicion, hook], i) => ({
    id: docId(b.monsterId, i + 1), monsterId: b.monsterId, chapter: i + 1, book: b.book, pending: !!b.pending,
    difficulty: DIFFICULTY[b.monsterId], type, title, technique, author: b.author, date: `Capítulo ${ROMAN[i]}`,
    intro, strategies: method.join("\n"), examples, suspicion, hook, price: chapterPrice(DIFFICULTY[b.monsterId], i + 1),
  })),
);

/** Coleções iniciais: o Codex (tudo) e um livro completo por Monstro (ids 101 a 110). */
export const ARCHIVE_COLLECTIONS = [
  { id: 1, codex: true, all: true, docIds: [], price: CODEX_PRICE, visible: true, name: "Codex dos Monstros",
    description: "Todos os livros de todos os Monstros, inclusive os capítulos publicados depois. A bíblia de quem quer jogar com qualquer criatura." },
  ...BOOKS.map((b) => ({ id: 100 + b.monsterId, monsterId: b.monsterId, all: false, visible: true, name: `Livro completo: ${b.book}`,
    docIds: ARCHIVE_DOCS.filter((d) => d.monsterId === b.monsterId).map((d) => d.id), price: bookPrice(DIFFICULTY[b.monsterId]),
    description: `Os 7 capítulos do livro, com ${Math.round(BOOK_DISCOUNT * 100)}% de desconto sobre os avulsos.` })),
];
