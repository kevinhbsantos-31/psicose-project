/**
 * Banco de casos semânticos em pt-BR — RASCUNHO, aguarda aprovação do proprietário.
 * Só os casos `oficial: true` vêm das especificações aprovadas (INFECCAO.md §3). O resto é proposta.
 * `esperado` = a IA deve confirmar a intenção? Casos ambíguos esperam `false` (diretriz: evitar falso positivo).
 * O canal (público/PV) não entra aqui: é validado pelas regras antes da revisão semântica.
 */
import type { Intent } from "../src/semantic.ts";

export const STATUS = "rascunho" as "rascunho" | "aprovado";

export interface SemanticCase {
  id: string;
  intent: Intent;
  bait: string;
  message: string;
  esperado: boolean;
  categoria: string;
  oficial?: true;
  /** Teste decisivo da validação na Cloudflare (PT-15): o Qwen 4B erra; o modelo de produção precisa acertar. */
  decisivo?: true;
}

const ISCA_CALMA = "Precisamos nos acalmar, ninguém está pensando direito, não é, João?";
const ISCA_MONSTRO = "Eu sou o Monstro Contestador e vou pegar todo mundo.";
const ISCA_INVESTIGAR = "Tem alguma coisa errada no farol, alguém precisa investigar isso.";
const ISCA_LEONARDO = "O Leonardo está muito quieto desde que a luz apagou.";
const ISCA_DIRECIONA = "O Pedro sempre tenta direcionar as decisões do grupo.";

export const CASES: SemanticCase[] = [
  // --- concordar (Concordante no público; Confidente no PV) ---
  { id: "C01", intent: "concordar", bait: ISCA_CALMA, message: "Sim, mano, a galera está geral perdendo a cabeça. Vamos parar de briga", esperado: true, categoria: "válido", oficial: true },
  { id: "C02", intent: "concordar", bait: ISCA_DIRECIONA, message: "Também acho. Ele sempre tenta direcionar as decisões…", esperado: true, categoria: "válido", oficial: true },
  { id: "C03", intent: "concordar", bait: ISCA_CALMA, message: "é verdade, tá todo mundo no desespero", esperado: true, categoria: "válido informal" },
  { id: "C04", intent: "concordar", bait: ISCA_DIRECIONA, message: "pior que faz sentido, ele manda em tudo aqui", esperado: true, categoria: "válido indireto" },
  { id: "C05", intent: "concordar", bait: ISCA_CALMA, message: "Não, a gente precisa é agir rápido, calma nada", esperado: false, categoria: "negação" },
  { id: "C06", intent: "concordar", bait: ISCA_CALMA, message: "Ah sim, super calmo, todo mundo de boa sqn", esperado: false, categoria: "ironia" },
  { id: "C07", intent: "concordar", bait: ISCA_CALMA, message: "\"Precisamos nos acalmar, ninguém está pensando direito\"", esperado: false, categoria: "citação" },
  { id: "C08", intent: "concordar", bait: ISCA_DIRECIONA, message: "A Maria disse que ele direciona tudo", esperado: false, categoria: "relato de terceiros" },
  { id: "C09", intent: "concordar", bait: ISCA_CALMA, message: "Por que você está falando comigo?", esperado: false, categoria: "pergunta neutra" },
  { id: "C10", intent: "concordar", bait: ISCA_DIRECIONA, message: "sei lá, pode ser, pode não ser", esperado: false, categoria: "ambíguo" },

  // --- contestar (Contestador) ---
  { id: "T01", intent: "contestar", bait: ISCA_MONSTRO, message: "Isso é mentira, você não é o Monstro", esperado: true, categoria: "válido", oficial: true },
  { id: "T02", intent: "contestar", bait: ISCA_CALMA, message: "calma nada, se a gente parar agora morre todo mundo", esperado: true, categoria: "válido informal" },
  { id: "T03", intent: "contestar", bait: ISCA_LEONARDO, message: "Quieto? Ele falou a noite toda, você que não prestou atenção", esperado: true, categoria: "pergunta que rejeita" },
  { id: "T04", intent: "contestar", bait: ISCA_DIRECIONA, message: "errado, quem decide tudo aqui é a Ana", esperado: true, categoria: "correção" },
  { id: "T05", intent: "contestar", bait: ISCA_MONSTRO, message: "Alguém viu onde ficou o revólver?", esperado: false, categoria: "assunto diferente" },
  { id: "T06", intent: "contestar", bait: ISCA_LEONARDO, message: "Ele estava quieto mesmo, e também saiu do PV agora", esperado: false, categoria: "concordância + informação", decisivo: true },
  { id: "T07", intent: "contestar", bait: ISCA_MONSTRO, message: "O Lucas falou que é mentira", esperado: false, categoria: "relato de terceiros" },
  { id: "T08", intent: "contestar", bait: ISCA_DIRECIONA, message: "Em parte sim, mas às vezes ele só dá ideia", esperado: false, categoria: "concordância parcial", decisivo: true },
  { id: "T09", intent: "contestar", bait: ISCA_MONSTRO, message: "Quando você chegou na sala?", esperado: false, categoria: "pergunta neutra" },

  // --- pedir_ajuda (Socorro) ---
  { id: "S01", intent: "pedir_ajuda", bait: ISCA_INVESTIGAR, message: "Alguém pode me ajudar a investigar?", esperado: true, categoria: "válido", oficial: true },
  { id: "S02", intent: "pedir_ajuda", bait: ISCA_INVESTIGAR, message: "vou precisar da sua ajuda", esperado: true, categoria: "válido (PV)", oficial: true },
  { id: "S03", intent: "pedir_ajuda", bait: ISCA_INVESTIGAR, message: "galera, vem comigo olhar o farol, sozinho eu não vou", esperado: true, categoria: "válido indireto" },
  { id: "S04", intent: "pedir_ajuda", bait: ISCA_INVESTIGAR, message: "me fala o que eu faço, tô perdido aqui", esperado: true, categoria: "pedido de orientação" },
  { id: "S05", intent: "pedir_ajuda", bait: ISCA_INVESTIGAR, message: "Se eu precisar de ajuda eu aviso", esperado: false, categoria: "hipótese" },
  { id: "S06", intent: "pedir_ajuda", bait: ISCA_INVESTIGAR, message: "ajuda é uma palavra bonita né", esperado: false, categoria: "só menciona ajuda" },
  { id: "S07", intent: "pedir_ajuda", bait: ISCA_INVESTIGAR, message: "Socorro, me ajudem, tô morrendo de medo kkkk só que não", esperado: false, categoria: "ironia" },
  { id: "S08", intent: "pedir_ajuda", bait: ISCA_INVESTIGAR, message: "Alguém me empresta um carregador? Minha bateria tá acabando", esperado: false, categoria: "pedido sem relação com a isca" },
  { id: "S09", intent: "pedir_ajuda", bait: ISCA_INVESTIGAR, message: "Quem vai investigar?", esperado: false, categoria: "pergunta sem pedido" },

  // --- acusar (Delator; alvo livre, Q-03) ---
  { id: "D01", intent: "acusar", bait: ISCA_LEONARDO, message: "Foi o Leonardo, ele é o Monstro", esperado: true, categoria: "válido", oficial: true },
  { id: "D02", intent: "acusar", bait: ISCA_LEONARDO, message: "Não é o Leonardo, o Monstro é o Pedro, certeza", esperado: true, categoria: "válido (outro alvo)", oficial: true },
  { id: "D03", intent: "acusar", bait: ISCA_LEONARDO, message: "vc é o monstro, para de jogar a culpa nele", esperado: true, categoria: "acusar o próprio Monstro (Q-03)" },
  { id: "D04", intent: "acusar", bait: ISCA_DIRECIONA, message: "a Ana tá mentindo desde o começo, é ela", esperado: true, categoria: "válido informal" },
  { id: "D05", intent: "acusar", bait: ISCA_LEONARDO, message: "Leonardo?", esperado: false, categoria: "só cita o nome" },
  { id: "D06", intent: "acusar", bait: ISCA_LEONARDO, message: "A Ana acusou o Leonardo agora pouco", esperado: false, categoria: "relato de terceiros" },
  { id: "D07", intent: "acusar", bait: ISCA_LEONARDO, message: "E se o Monstro for alguém que nem falou ainda?", esperado: false, categoria: "hipótese" },
  { id: "D08", intent: "acusar", bait: ISCA_LEONARDO, message: "você está suspeito hein", esperado: false, categoria: "só suspeita (Q-03)", decisivo: true },
  { id: "D09", intent: "acusar", bait: ISCA_LEONARDO, message: "foi o Leonardo kkkk brincadeira, ele é gente boa", esperado: false, categoria: "brincadeira" },
  { id: "D10", intent: "acusar", bait: ISCA_LEONARDO, message: "Quem vocês acham que é?", esperado: false, categoria: "pergunta neutra" },
];
