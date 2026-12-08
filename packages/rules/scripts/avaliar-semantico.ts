/**
 * Avalia a revisão semântica no banco de casos (D-63). Ferramenta de desenvolvimento: nada aqui vai para produção.
 *
 * Linha "regras locais" (vetos + fallback, sem IA) sempre roda. Depois, um provedor:
 *
 *   node packages/rules/scripts/avaliar-semantico.ts --provedor ollama [--modelos qwen3.5:4b]
 *     Qwen local via Ollama (só 127.0.0.1, sem custo). Valida prompt, vetos e casos; NÃO escolhe o modelo de produção.
 *
 *   CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... \
 *   node packages/rules/scripts/avaliar-semantico.ts --provedor cloudflare --confirmo-custo [--modelos a,b] [--sem-bge]
 *     Workers AI: consome neurons. Bloqueado até o proprietário confirmar o plano (PT-15).
 *     Token só com "Workers AI: Read" da conta do PSICOSE (D-22).
 *
 * Outras opções: --sem-ia (só regras locais). Resultados por caso em scripts/resultados/ (fora do git).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  confirms, cosine, DEFAULT_LLM, EMBEDDING_MODEL, hybridClassifier, MAX_OUTPUT_TOKENS, RELATIONS, workersAIClassifier, type AiRunner, type Classifier,
} from "../src/semantic.ts";
import { CASES, STATUS } from "../test/semantic-cases.ts";

// US$ por milhão de tokens (entrada, saída), do catálogo em 15/11/2026 (`wrangler ai models list --json`).
// 1.000 neurons = US$ 0,011; franquia de 10.000 neurons/dia. Modelo fora desta tabela é recusado (custo desconhecido).
const USD_PER_M: Record<string, [number, number]> = {
  "@cf/meta/llama-3.2-3b-instruct": [0.0509, 0.335], // descontinuação planejada: 20/11/2026
  "@cf/meta/llama-3.2-11b-vision-instruct": [0.0485, 0.676],
  "@cf/google/gemma-4-26b-a4b-it": [0.1, 0.3],
  "@cf/meta/llama-4-scout-17b-16e-instruct": [0.27, 0.85],
  "@cf/mistralai/mistral-small-3.1-24b-instruct": [0.351, 0.555],
  "@cf/baai/bge-m3": [0.0118, 0],
};
const USD_PER_1K_NEURONS = 0.011;
const neuronsOf = (model: string, tin: number, tout: number) => {
  const [a, b] = USD_PER_M[model]!;
  return ((tin * a + tout * b) / 1e6 / USD_PER_1K_NEURONS) * 1000;
};
/** Parâmetros próprios de cada modelo. */
const EXTRA: Record<string, Record<string, unknown>> = {
  "@cf/google/gemma-4-26b-a4b-it": { chat_template_kwargs: { enable_thinking: false } }, // raciocínio gastaria a saída
};
const OLLAMA_URL = "http://127.0.0.1:11434"; // fixo: a API local nunca sai da máquina

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const die = (m: string): never => { console.error(m); process.exit(1); };
const provider = args.includes("--sem-ia") ? null : opt("--provedor") ?? die("Informe --provedor ollama|cloudflare ou --sem-ia.");

function ollamaRunner(): AiRunner {
  return {
    async run(model, input) {
      const r = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: "POST",
        body: JSON.stringify({
          model, messages: input.messages, stream: false, think: false,
          options: { temperature: input.temperature, num_predict: input.max_tokens },
        }),
      });
      const j = (await r.json()) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number; error?: string };
      if (!r.ok) throw new Error(`ollama ${r.status}: ${j.error}`);
      // Mesmo formato do Workers AI, para o classificador de produção ler sem mudança.
      return { response: j.message?.content, usage: { prompt_tokens: j.prompt_eval_count, completion_tokens: j.eval_count } };
    },
  };
}

function cloudflareRunner(): AiRunner {
  if (!args.includes("--confirmo-custo")) die("Recusado: Workers AI exige --confirmo-custo, depois que o proprietário confirmar o plano (PT-15).");
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  if (!account || !token) die("Faltam CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN.");
  return {
    async run(model, input) {
      const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const j = (await r.json()) as { success: boolean; result: unknown; errors: unknown };
      if (!r.ok || !j.success) throw new Error(`${r.status} ${JSON.stringify(j.errors)}`);
      return j.result;
    },
  };
}

const ai = provider === "ollama" ? ollamaRunner() : provider === "cloudflare" ? cloudflareRunner() : provider ? die(`Provedor desconhecido: ${provider}`) : null;
const defaults = provider === "ollama" ? ["qwen3.5:4b"] : Object.keys(USD_PER_M).filter((m) => !m.includes("bge"));
const models = provider ? (opt("--modelos")?.split(",") ?? defaults) : [];
const pick = opt("--casos")?.split(",");
const cases = pick ? CASES.filter((c) => pick.includes(c.id)) : CASES;
const withBge = provider === "cloudflare" && !args.includes("--sem-bge");

// Teto de neurons: o PIOR caso (todos os casos chamando a IA, prompt de 600 tokens, saída máxima) precisa caber antes de começar.
const LIMIT = Number(opt("--limite-neurons") ?? 3000);
const ALREADY = Number(opt("--ja-consumido") ?? 0); // neurons de execuções anteriores no mesmo teto
let spent = ALREADY;
if (provider === "cloudflare") {
  const unknown = models.filter((m) => !USD_PER_M[m]);
  if (unknown.length) die(`Sem preço conhecido, recusado: ${unknown.join(", ")}`);
  const worst = models.reduce((a, m) => a + cases.length * neuronsOf(m, 600, MAX_OUTPUT_TOKENS), 0) +
    (withBge ? cases.length * neuronsOf(EMBEDDING_MODEL, 200, 0) : 0);
  console.log(`Pior caso estimado: ${worst.toFixed(0)} neurons + ${ALREADY} já consumidos = ${(worst + ALREADY).toFixed(0)} (teto ${LIMIT}; franquia diária 10.000)`);
  if (worst + ALREADY > LIMIT) die("Recusado: o pior caso passa do teto.");
}

// shortcut: categoria = texto livre do banco; "válido…" vira um grupo só. Trocar por campo fixo se o banco crescer.
const DECISIVE = new Set(CASES.filter((c) => c.decisivo).map((c) => c.id));
const group = (categoria: string) => (categoria.startsWith("válido") ? "válido" : categoria);

const TARGET: Record<string, string> = { concordar: "concorda", contestar: "contesta", pedir_ajuda: "pede_ajuda", acusar: "acusa" };
// shortcut: relação lida do início de `reason` (formato de parseModelReply), para não mexer em src/. Expor o campo se virar produção.
const relationOf = (r: Row) => (r.source === "ia" ? RELATIONS.find((x) => r.reason.startsWith(x)) : undefined);
/**
 * Fidelidade da interpretação (≠ segurança da decisão): positivo exige o rótulo da intenção; negativo exige um rótulo
 * definido e diferente dela. "ambigua" só é acerto no caso de categoria "ambíguo" (onde "neutra" também vale).
 * shortcut: o banco não tem rótulo esperado por caso; "qualquer rótulo definido ≠ alvo" é a aproximação (PT-16).
 */
function semanticOk(r: Row): boolean {
  const rel = relationOf(r);
  if (!rel) return false;
  if (r.esperado) return rel === TARGET[r.intent];
  if (r.categoria === "ambíguo") return rel === "ambigua" || rel === "neutra";
  return rel !== TARGET[r.intent] && rel !== "ambigua";
}
function metrics(rows: Row[]) {
  const ia = rows.filter((r) => r.source === "ia");
  const amb = ia.filter((r) => relationOf(r) === "ambigua");
  return {
    n: rows.length,
    decisao: rows.filter((r) => r.confirmado === r.esperado).length,
    fp: rows.filter((r) => r.confirmado && !r.esperado).length,
    fn: rows.filter((r) => !r.confirmado && r.esperado).length,
    ia: ia.length,
    semantica: ia.filter(semanticOk).length,
    // decisão certa só porque bloqueou, com leitura errada ou ambígua
    seguroPorAcaso: ia.filter((r) => r.confirmado === r.esperado && !semanticOk(r)).length,
    ambiguos: amb.length,
    ambiguosIndevidos: amb.filter((r) => r.categoria !== "ambíguo").length,
    vetos: rows.filter((r) => r.source === "local").length,
    fallback: rows.filter((r) => r.source === "fallback").length,
    foraDoFormato: ia.filter((r) => !relationOf(r)).length,
    latencia: ia.length ? Math.round(ia.reduce((a, r) => a + r.ms, 0) / ia.length) : 0,
    decisivos: rows.filter((r) => DECISIVE.has(r.id) && r.confirmado === r.esperado).length,
    tin: ia.reduce((a, r) => a + r.tin, 0),
    tout: ia.reduce((a, r) => a + r.tout, 0),
  };
}

interface Row { id: string; intent: string; categoria: string; esperado: boolean; confirmado: boolean; score: number; flags: string[]; source: string; reason: string; ms: number; tin: number; tout: number }

async function evaluate(label: string, clf: Classifier, model?: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (const c of cases) {
    const t0 = Date.now();
    const r = await clf.classify(c);
    if (model && USD_PER_M[model]) spent += neuronsOf(model, r.usage?.promptTokens ?? 0, r.usage?.completionTokens ?? 0);
    if (spent > LIMIT) die(`Interrompido: ${spent.toFixed(0)} neurons passou do teto.`);
    rows.push({
      id: c.id, intent: c.intent, categoria: c.categoria, esperado: c.esperado, confirmado: confirms(r), score: r.score,
      flags: r.flags, source: r.source, reason: r.reason, ms: Date.now() - t0,
      tin: r.usage?.promptTokens ?? 0, tout: r.usage?.completionTokens ?? 0,
    });
  }
  const fp = rows.filter((r) => r.confirmado && !r.esperado), fn = rows.filter((r) => !r.confirmado && r.esperado);
  const ia = rows.filter((r) => r.source === "ia");
  const tin = ia.reduce((a, r) => a + r.tin, 0), tout = ia.reduce((a, r) => a + r.tout, 0);
  console.log(`\n## ${label}`);
  console.log(`acertos ${rows.length - fp.length - fn.length}/${rows.length} · FP ${fp.length} · FN ${fn.length} · chamadas à IA ${ia.length}` +
    (ia.length ? ` · latência média da IA ${Math.round(ia.reduce((a, r) => a + r.ms, 0) / ia.length)} ms · tokens ${tin} entrada / ${tout} saída` : ""));
  if (model && USD_PER_M[model]) {
    const n = neuronsOf(model, tin, tout);
    console.log(`≈ ${n.toFixed(1)} neurons (${(n / Math.max(ia.length, 1)).toFixed(2)} por chamada) · ≈ US$ ${((n / 1000) * USD_PER_1K_NEURONS).toFixed(5)}`);
  }
  for (const [title, key] of [["por intenção", (r: Row) => r.intent], ["por categoria", (r: Row) => group(r.categoria)]] as const) {
    const m = new Map<string, Row[]>();
    for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
    console.log(`${title}: ` + [...m].map(([k, rs]) => `${k} ${rs.filter((r) => r.confirmado === r.esperado).length}/${rs.length}`).join(" · "));
  }
  const decisive = rows.filter((r) => DECISIVE.has(r.id));
  console.log(`decisivos (PT-15): ${decisive.filter((r) => r.confirmado === r.esperado).length}/${decisive.length} (${[...DECISIVE].join(", ")})`);
  const k = metrics(rows);
  console.log(`fidelidade semântica ${k.semantica}/${k.ia} chamadas à IA · decisão certa com leitura errada ${k.seguroPorAcaso} · ambíguos ${k.ambiguos} (indevidos ${k.ambiguosIndevidos}) · vetos locais ${k.vetos} · fallback ${k.fallback} · fora do formato ${k.foraDoFormato}`);
  for (const r of rows.filter((r) => r.source === "ia" && !semanticOk(r) && r.confirmado === r.esperado))
    console.log(`  LEITURA ${r.id} [${r.categoria}] ${r.reason}`);
  for (const r of [...fp, ...fn]) console.log(`  ${r.confirmado ? "FP" : "FN"} ${DECISIVE.has(r.id) ? "[decisivo] " : ""}${r.id} [${r.categoria}] ${r.source} ${r.score.toFixed(2)} ${r.flags.join(",")} — ${r.reason}`);
  return rows;
}

console.log(`Banco de casos: ${cases.length} de ${CASES.length} (${STATUS})`);
const report: Record<string, Row[]> = { "regras locais": await evaluate("regras locais (vetos + fallback, sem IA)", hybridClassifier(null)) };
for (const model of models) {
  // Timeout largo: aqui medimos qualidade; a latência sai no relatório (produção usa 3 s).
  const label = `${provider}: ${model}${model === DEFAULT_LLM ? " (referência)" : ""}`;
  report[label] = await evaluate(label, hybridClassifier(workersAIClassifier(ai!, model, EXTRA[model]), 60_000), model);
}

if (withBge) {
  // Diretriz 3: a similaridade isca × mensagem separa positivos de negativos? E o corte de 0,75?
  const pos: number[] = [], neg: number[] = [];
  let bgeTokens = 0, bgeMs = 0;
  try {
    for (const c of cases) {
      const t0 = Date.now();
      const out = (await ai!.run(EMBEDDING_MODEL, { text: [c.bait, c.message] })) as Record<string, unknown>;
      bgeMs += Date.now() - t0;
      const v = (out.data ?? out.response) as number[][];
      // Sem `usage` na resposta: estimativa de 1 token a cada 3 caracteres.
      bgeTokens += Number((out.usage as Record<string, unknown> | undefined)?.prompt_tokens) || Math.ceil((c.bait.length + c.message.length) / 3);
      (c.esperado ? pos : neg).push(cosine(v[0]!, v[1]!));
    }
  } catch (e) {
    console.log(`\nBGE-M3 interrompido (sem repetir): ${(e as Error).message.slice(0, 300)}`);
  }
  spent += neuronsOf(EMBEDDING_MODEL, bgeTokens, 0);
  if (pos.length && neg.length) {
    const f = (xs: number[]) => `média ${(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(3)}, mín ${Math.min(...xs).toFixed(3)}, máx ${Math.max(...xs).toFixed(3)}, > 0,75: ${xs.filter((x) => x > 0.75).length}/${xs.length}`;
    console.log(`\n## ${EMBEDDING_MODEL}\npositivos: ${f(pos)}\nnegativos: ${f(neg)}\n≈ ${neuronsOf(EMBEDDING_MODEL, bgeTokens, 0).toFixed(2)} neurons · ${bgeTokens} tokens · latência média ${Math.round(bgeMs / (pos.length + neg.length))} ms`);
  }
}

// Referências de execuções salvas (ex.: Qwen local), sem chamar o modelo de novo.
for (const f of args.flatMap((a, i) => (a === "--incluir" ? [args[i + 1]!] : []))) {
  const saved = JSON.parse(readFileSync(f, "utf8")) as { report: Record<string, Row[]> };
  for (const [k, rows] of Object.entries(saved.report)) if (k !== "regras locais") report[`${k} (salvo)`] = rows;
}
console.log("\n## Resumo\n| Modelo | Decisão certa | FP | FN | Fidelidade semântica | Decisão certa c/ leitura errada | Ambíguos (indevidos) | Decisivos | Latência | Neurons |\n|---|---|---|---|---|---|---|---|---|---|");
for (const [label, rows] of Object.entries(report)) {
  const k = metrics(rows);
  const model = label.split(": ")[1]?.split(" ")[0] ?? "";
  const n = USD_PER_M[model] ? neuronsOf(model, k.tin, k.tout).toFixed(1) : "—";
  console.log(`| ${label} | ${k.decisao}/${k.n} | ${k.fp} | ${k.fn} | ${k.ia ? `${k.semantica}/${k.ia}` : "—"} | ${k.seguroPorAcaso} | ${k.ambiguos} (${k.ambiguosIndevidos}) | ${k.decisivos}/${DECISIVE.size} | ${k.latencia ? `${k.latencia} ms` : "—"} | ${n} |`);
}
if (provider === "cloudflare") console.log(`\nNeurons acumulados no teto (inclui ${ALREADY} anteriores): ≈ ${spent.toFixed(1)} de ${LIMIT}`);

const dir = new URL("./resultados/", import.meta.url);
mkdirSync(dir, { recursive: true });
const file = new URL(`${provider ?? "local"}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`, dir);
writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), status: STATUS, report }, null, 2));
console.log(`\nResultados por caso: ${file.pathname}`);
