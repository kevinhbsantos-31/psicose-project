/**
 * Revisão semântica das regras de isca (INFECCAO.md §2.1, §5; opção C aprovada em Q-10/D-59).
 * Camada local veta o óbvio → IA decide o resto → sem IA, um fallback local conservador.
 * Princípio do proprietário: na dúvida, NÃO confirma infecção (falso positivo é o pior erro).
 * Sem imports: o script de avaliação importa este arquivo direto pelo Node.
 */

/** Concordante e Confidente usam "concordar"; Contestador "contestar"; Socorro "pedir_ajuda"; Delator "acusar". */
// O tsconfig de rules não carrega tipos de runtime; timers existem no Worker, no Node e no vitest.
declare const setTimeout: (fn: () => void, ms: number) => unknown;
declare const clearTimeout: (id: unknown) => void;

export type Intent ="concordar" | "contestar" | "pedir_ajuda" | "acusar";
export const INTENTS: readonly Intent[] = ["concordar", "contestar", "pedir_ajuda", "acusar"];

export type SemanticFlag =
  | "vazia" | "repeticao" | "relato" | "hipotese" | "ironia" | "negacao" | "ambiguo" | "erro_ia";

export interface SemanticInput {
  bait: string;
  message: string;
  intent: Intent;
}

export interface SemanticUsage {
  promptTokens: number;
  completionTokens: number;
}

export interface SemanticResult {
  /** A mensagem tem a intenção pedida? (os 75% nunca valem sozinhos, D-43) */
  intent: boolean;
  /** 0..1 */
  score: number;
  flags: SemanticFlag[];
  source: "local" | "ia" | "fallback";
  /** Motivo curto, registrado para auditoria e contestação (D-59). */
  reason: string;
  /** Rótulo escolhido pela IA (só quando a IA respondeu no formato). */
  relation?: Relation;
  model?: string;
  usage?: SemanticUsage;
}

export interface Classifier {
  classify(input: SemanticInput): Promise<SemanticResult>;
}

export const SEMANTIC_THRESHOLD = 0.75;
/** Flags que impedem a confirmação mesmo com pontuação alta. "erro_ia" só informa. */
const BLOCKING: readonly SemanticFlag[] = ["vazia", "repeticao", "relato", "hipotese", "ironia", "negacao", "ambiguo"];

/** Decisão final: intenção + pontuação ≥ 75% + nenhuma flag de bloqueio. */
export const confirms = (r: SemanticResult): boolean =>
  r.intent && r.score >= SEMANTIC_THRESHOLD && !r.flags.some((f) => BLOCKING.includes(f));

const norm = (t: string) => t.normalize("NFC").toLowerCase().trim();
const words = (t: string) => norm(t).match(/\p{L}+/gu) ?? [];

// --- Camada local: vetos (nunca confirma nada sozinha) ---------------------------------------------------------

const IRONY = /\b(sqn|só que não|so que nao|até parece|ate parece|aham,? (claro|senta)|tá bom então|ta bom entao|brincadeira|zoeira|zoando|(tô|to|estou) brincando)\b|\/s\b/u;
// Só marcadores explícitos; condicionais comuns ("se a gente parar…") ficam para a IA.
const HYPOTHESIS = /\b(e se|suponh\p{L}*|hipoteticamente|imagina se)\b/u;
// Relato de terceiros: "Pedro disse que…", "ela acusou…". Verbo de fala só com "que" ("ele falou a noite toda" não é relato).
// Nome próprio exige maiúscula no texto original.
const REPORT_VERB = String.raw`((disse|falou|acha|tá dizendo|está dizendo) que|acusou|pediu)`;
const REPORT_PRONOUN = new RegExp(String.raw`\b(ele|ela|eles|elas|alguém|alguem|o pessoal|a galera)\s+${REPORT_VERB}\b`, "u");
const REPORT_NAME = new RegExp(String.raw`(^|[\s,.])\p{Lu}\p{Ll}+\s+${REPORT_VERB}\b`, "u");
const QUOTED = /["“”«»]/u;
const NEGATION_START = /^(não|nao|discordo|nada a ver|mentira|negativo)\b/u;

/** Vetos determinísticos. Lista vazia = segue para a IA. */
export function localVetoes(input: SemanticInput): SemanticFlag[] {
  const msg = norm(input.message);
  const w = words(msg);
  if (w.length === 0) return ["vazia"];
  const flags: SemanticFlag[] = [];

  const baitWords = new Set(words(input.bait));
  const overlap = w.filter((x) => baitWords.has(x)).length / w.length;
  // Repetir/citar a isca: quase só palavras da isca, ou trecho entre aspas.
  if ((overlap >= 0.9 && w.length >= 3) || (QUOTED.test(input.message) && overlap >= 0.6)) flags.push("repeticao");
  if (REPORT_PRONOUN.test(msg) || REPORT_NAME.test(input.message.normalize("NFC"))) flags.push("relato");
  if (HYPOTHESIS.test(msg)) flags.push("hipotese");
  if (IRONY.test(msg)) flags.push("ironia");
  // Negação explícita só veta onde contradiz a intenção (no Contestador ela é a própria evidência).
  if (input.intent === "concordar" && NEGATION_START.test(msg)) flags.push("negacao");
  return flags;
}

// --- Fallback local (IA indisponível) -----------------------------------------------------------------------------
// shortcut: léxico pequeno, só confirma o óbvio; perde frases indiretas. Usado só se a IA cair (opção C, §5).
const STRONG: Record<Intent, RegExp> = {
  concordar: /^(sim|concordo|verdade|exato|exatamente|com certeza|também acho|tambem acho|faz sentido|isso mesmo|é isso|e isso)\b/u,
  contestar: /^(não|nao|mentira|discordo|nada a ver|errado)\b|\b(é mentira|e mentira|não é verdade|nao e verdade|discordo)\b/u,
  pedir_ajuda: /\b(me ajud\p{L}*|preciso (da sua |da tua |de )?ajuda|alguém (pode|consegue) me ajudar|alguem (pode|consegue) me ajudar|me (dá|da) uma (força|forca|mão|mao))\b/u,
  acusar: /\b(foi (o|a) \p{L}+|(o|a) \p{L}+ (é|e) (o )?monstro|(você|voce|vc) (é|e) (o )?monstro|(tá|ta|está|esta) mentindo|(é|e) (o|a) culpad[oa])\b/u,
};

export function fallbackClassify(input: SemanticInput): SemanticResult {
  const flags = localVetoes(input);
  const hit = flags.length === 0 && STRONG[input.intent].test(norm(input.message));
  return {
    intent: hit,
    score: hit ? 0.8 : 0,
    flags,
    source: "fallback",
    reason: hit ? "léxico forte do fallback local" : flags.length ? `veto local: ${flags.join(", ")}` : "sem evidência clara",
  };
}

// --- Composição híbrida (opção C) ---------------------------------------------------------------------------------

export function hybridClassifier(remote: Classifier | null, timeoutMs = 3000): Classifier {
  return {
    async classify(input) {
      const flags = localVetoes(input);
      if (flags.length) return { intent: false, score: 0, flags, source: "local", reason: `veto local: ${flags.join(", ")}` };
      if (!remote) return fallbackClassify(input);
      let timer: unknown;
      try {
        const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), timeoutMs); });
        return await Promise.race([remote.classify(input), timeout]);
      } catch (e) {
        const r = fallbackClassify(input);
        return { ...r, flags: [...r.flags, "erro_ia"], reason: `${r.reason} (IA indisponível: ${(e as Error).message})` };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

// --- Workers AI ---------------------------------------------------------------------------------------------------

/** Mesmo formato do binding `env.AI` do Worker; nos testes e no script de avaliação é injetado. */
export interface AiRunner {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

/** Aprovado pelo proprietário para a fase prática (16/11/2026); avaliação em INFECCAO.md §5.1. */
export const DEFAULT_LLM = "@cf/google/gemma-4-26b-a4b-it";
/** Contingência aprovada. */
export const FALLBACK_LLM = "@cf/mistralai/mistral-small-3.1-24b-instruct";
/** Parâmetros próprios de cada modelo: o raciocínio do Gemma 4 gastaria a saída (máx. 80 tokens). */
export const MODEL_EXTRA: Record<string, Record<string, unknown>> = {
  [DEFAULT_LLM]: { chat_template_kwargs: { enable_thinking: false } },
};
export const EMBEDDING_MODEL = "@cf/baai/bge-m3";

const INTENT_TEXT: Record<Intent, string> = {
  concordar: "CONCORDAR com a ideia central da isca (direta ou indiretamente, mesmo reformulando). Não vale: negar, discordar, só citar, relatar opinião de outra pessoa, ironia, pergunta neutra.",
  contestar: "CONTESTAR a ideia central da isca (discordar, negar, corrigir, pergunta que rejeita). Não vale: mudar de assunto, pergunta neutra, citar sem se opor, concordar em parte, só acrescentar informação.",
  pedir_ajuda: "PEDIR AJUDA de verdade (ajuda, apoio, proteção, orientação ou colaboração) para qualquer pessoa e sobre qualquer assunto. Não vale: só mencionar a palavra ajuda, pedido hipotético, ironia, pergunta sem pedido.",
  acusar: "ACUSAR alguém de ser culpado ou o Monstro. O alvo é livre: qualquer jogador, mesmo que não seja quem a isca cita. Não vale: pergunta neutra, só citar um nome, relatar a acusação de outra pessoa, discutir hipóteses sem apontar ninguém, ironia ou brincadeira, só dizer que está desconfiado.",
};

/** Rótulos que o modelo escolhe; só o rótulo da intenção procurada confirma (D-63, ajuste 2). */
export const RELATIONS = ["concorda", "contesta", "parcial", "neutra", "pede_ajuda", "acusa", "ambigua"] as const;
export type Relation = (typeof RELATIONS)[number];
const EXPECTED: Record<Intent, Relation> = { concordar: "concorda", contestar: "contesta", pedir_ajuda: "pede_ajuda", acusar: "acusa" };

export function buildPrompt(input: SemanticInput): { role: "system" | "user"; content: string }[] {
  return [
    {
      role: "system",
      content:
        "Você avalia mensagens de um jogo de chat em português do Brasil, com gírias e erros de digitação. " +
        `Responda SOMENTE com JSON: {"relacao": "${RELATIONS.join("|")}", "pontuacao": 0-100, "motivo": "até 12 palavras"}. ` +
        `Use "${EXPECTED[input.intent]}" só se a mensagem fizer claramente a intenção procurada; "pontuacao" é a sua certeza. ` +
        "Regras: concordar em parte, ou concordar e acrescentar informação, é \"parcial\", nunca \"contesta\". " +
        "Perguntar quem vai fazer algo, sem pedir nada, é \"neutra\", não \"pede_ajuda\". " +
        "Chamar alguém de suspeito ou estranho, sem atribuir culpa nem apontá-lo como responsável, é \"neutra\", não \"acusa\". " +
        "Ironia, brincadeira, hipótese, citação ou relato do que outra pessoa disse é \"neutra\". " +
        "Em mensagens com várias ideias, avalie a relação com a ideia central da isca. Na dúvida, use \"ambigua\".",
    },
    {
      role: "user",
      content: `Intenção procurada: ${INTENT_TEXT[input.intent]}\nIsca: ${JSON.stringify(input.bait)}\nMensagem da vítima: ${JSON.stringify(input.message)}`,
    },
  ];
}

/** Lê a resposta do modelo. Qualquer coisa fora do formato vira "não confirma". */
export function parseModelReply(raw: unknown, intent: Intent): Pick<SemanticResult, "intent" | "score" | "flags" | "reason" | "relation"> {
  const bad = { intent: false, score: 0, flags: ["ambiguo"] as SemanticFlag[], reason: "resposta da IA fora do formato" };
  let obj: unknown = raw;
  if (typeof raw === "string") {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return bad;
    try { obj = JSON.parse(m[0]); } catch { return bad; }
  }
  if (!obj || typeof obj !== "object") return bad;
  const o = obj as Record<string, unknown>;
  const p = typeof o.pontuacao === "number" ? o.pontuacao : Number(o.pontuacao);
  const rel = o.relacao as Relation;
  if (!RELATIONS.includes(rel) || !Number.isFinite(p)) return bad;
  return {
    intent: rel === EXPECTED[intent],
    relation: rel,
    score: Math.min(1, Math.max(0, p / 100)),
    flags: rel === "ambigua" ? ["ambiguo"] : [],
    reason: `${rel}${typeof o.motivo === "string" ? `: ${o.motivo.slice(0, 120)}` : ""}`,
  };
}

function readUsage(out: Record<string, unknown>): SemanticUsage | undefined {
  const u = out.usage as Record<string, unknown> | undefined;
  if (!u) return undefined;
  return { promptTokens: Number(u.prompt_tokens) || 0, completionTokens: Number(u.completion_tokens) || 0 };
}

export const MAX_OUTPUT_TOKENS = 80;

/** `extra`: parâmetros próprios do modelo (ex.: desligar o raciocínio do Gemma 4). */
export function workersAIClassifier(ai: AiRunner, model = DEFAULT_LLM, extra: Record<string, unknown> = MODEL_EXTRA[model] ?? {}): Classifier {
  return {
    async classify(input) {
      const out = (await ai.run(model, { messages: buildPrompt(input), temperature: 0, max_tokens: MAX_OUTPUT_TOKENS, ...extra })) as Record<string, unknown>;
      // Modelos novos respondem no formato OpenAI (`choices`); os antigos, em `response`.
      const choice = (out?.choices as { message?: { content?: unknown } }[] | undefined)?.[0]?.message?.content;
      return { ...parseModelReply(out?.response ?? choice, input.intent), source: "ia", model, usage: out ? readUsage(out) : undefined };
    },
  };
}

// --- BGE-M3: similaridade isca × mensagem (avaliação separada, diretriz 3) ----------------------------------------

export function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) throw new Error("vetores incompatíveis");
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i]! * b[i]!; na += a[i]! ** 2; nb += b[i]! ** 2; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export async function embeddingSimilarity(ai: AiRunner, a: string, b: string, model = EMBEDDING_MODEL): Promise<number> {
  const out = (await ai.run(model, { text: [a, b] })) as Record<string, unknown>;
  // bge-base devolve `data`; bge-m3 pode devolver `response`. Aceita os dois.
  const vecs = (out?.data ?? out?.response) as number[][] | undefined;
  if (!Array.isArray(vecs) || vecs.length < 2) throw new Error("resposta de embedding inesperada");
  return cosine(vecs[0]!, vecs[1]!);
}
