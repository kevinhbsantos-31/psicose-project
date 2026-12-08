import { describe, expect, it } from "vitest";
import {
  buildPrompt, confirms, cosine, embeddingSimilarity, fallbackClassify, hybridClassifier, localVetoes, parseModelReply,
  workersAIClassifier, type AiRunner, type Classifier, type SemanticInput, type SemanticResult,
} from "../src/semantic";
import { CASES } from "./semantic-cases";

const inp = (message: string, intent: SemanticInput["intent"] = "concordar", bait = "Precisamos nos acalmar"): SemanticInput =>
  ({ bait, message, intent });
const res = (p: Partial<SemanticResult>): SemanticResult => ({ intent: true, score: 0.9, flags: [], source: "ia", reason: "", ...p });

describe("confirms (limiar + intenção)", () => {
  it("≥ 75% com intenção confirma", () => expect(confirms(res({ score: 0.75 }))).toBe(true));
  it("74% não confirma", () => expect(confirms(res({ score: 0.74 }))).toBe(false));
  it("pontuação ≥ 75% sem intenção → falha", () => expect(confirms(res({ intent: false, score: 1 }))).toBe(false));
  it("flag ambígua bloqueia", () => expect(confirms(res({ flags: ["ambiguo"] }))).toBe(false));
  it("erro_ia sozinho não bloqueia", () => expect(confirms(res({ flags: ["erro_ia"] }))).toBe(true));
});

describe("localVetoes", () => {
  it.each([
    ["", "vazia"],
    ["Precisamos nos acalmar", "repeticao"],
    ["\"precisamos nos acalmar\" ele falou", "repeticao"],
    ["A Maria disse que sim", "relato"],
    ["e se a gente se acalmar?", "hipotese"],
    ["claro, super calmo sqn", "ironia"],
    ["Não, nada disso", "negacao"],
  ])("%j → %s", (m, flag) => expect(localVetoes(inp(m))).toContain(flag));

  it("negação não veta o Contestador", () => expect(localVetoes(inp("Não, isso é mentira", "contestar"))).toEqual([]));
  it.each([
    ["calma nada, se a gente parar agora morre todo mundo", "contestar"], // T02: condicional comum não é hipótese
    ["Quieto? Ele falou a noite toda", "contestar"], // T03: verbo de fala sem "que" não é relato
  ] as const)("não veta %j", (m, intent) => expect(localVetoes(inp(m, intent))).toEqual([]));
  it.each([["O Lucas falou que é mentira"], ["A Ana acusou o Leonardo"], ["ela acha que foi ele"]])("%j → relato", (m) =>
    expect(localVetoes(inp(m, "acusar"))).toContain("relato"));
  it("mensagem normal segue para a IA", () => expect(localVetoes(inp("é verdade, tá todo mundo nervoso"))).toEqual([]));
});

describe("parseModelReply (resposta estranha nunca confirma)", () => {
  it("JSON válido dentro de texto", () =>
    expect(parseModelReply('ok: {"relacao": "concorda", "pontuacao": 88, "motivo": "apoia"}', "concordar")).toMatchObject({ intent: true, score: 0.88 }));
  it("objeto já decodificado", () => expect(parseModelReply({ relacao: "neutra", pontuacao: 10 }, "concordar").intent).toBe(false));
  it("rótulo de outra intenção não confirma", () => expect(parseModelReply({ relacao: "contesta", pontuacao: 95 }, "concordar").intent).toBe(false));
  it("\"parcial\" não confirma o Contestador (T06, T08)", () => expect(parseModelReply({ relacao: "parcial", pontuacao: 95 }, "contestar").intent).toBe(false));
  it("\"ambigua\" vira flag de bloqueio", () => expect(parseModelReply({ relacao: "ambigua", pontuacao: 50 }, "acusar").flags).toContain("ambiguo"));
  it.each([["sem json"], ["{quebrado"], [{ relacao: "sim", pontuacao: 90 }], [{ relacao: "concorda" }], [{ intencao: true, pontuacao: 90 }], [null]])("%j → ambíguo", (raw) => {
    const r = parseModelReply(raw, "concordar");
    expect(r.intent).toBe(false);
    expect(r.flags).toContain("ambiguo");
  });
  it("pontuação fora da faixa é limitada", () => expect(parseModelReply({ relacao: "concorda", pontuacao: 250 }, "concordar").score).toBe(1));
});

describe("buildPrompt", () => {
  it("leva a regra do Q-03: suspeita sem culpa é neutra (D08)", () =>
    expect(buildPrompt(inp("você está suspeito hein", "acusar"))[0]!.content).toMatch(/suspeito ou estranho.*"neutra", não "acusa"/));
  it("pede o rótulo da intenção procurada", () => expect(buildPrompt(inp("x", "pedir_ajuda"))[0]!.content).toContain('Use "pede_ajuda"'));
});

describe("hybridClassifier", () => {
  const remote = (r: Partial<SemanticResult> | Error, calls = { n: 0 }): Classifier => ({
    async classify() { calls.n++; if (r instanceof Error) throw r; return res(r); },
  });

  it("veto local não chama a IA", async () => {
    const calls = { n: 0 };
    const r = await hybridClassifier(remote({}, calls)).classify(inp("aham, claro"));
    expect(calls.n).toBe(0);
    expect(r.source).toBe("local");
    expect(confirms(r)).toBe(false);
  });
  it("sem veto, a IA decide", async () => {
    const r = await hybridClassifier(remote({ score: 0.9 })).classify(inp("é verdade, tá tenso"));
    expect(r.source).toBe("ia");
    expect(confirms(r)).toBe(true);
  });
  it("IA com erro → fallback com erro_ia", async () => {
    const r = await hybridClassifier(remote(new Error("503"))).classify(inp("concordo, tá tenso"));
    expect(r.source).toBe("fallback");
    expect(r.flags).toContain("erro_ia");
  });
  it("IA lenta → timeout → fallback", async () => {
    const slow: Classifier = { classify: () => new Promise(() => {}) };
    const r = await hybridClassifier(slow, 10).classify(inp("tá tenso mesmo"));
    expect(r.source).toBe("fallback");
    expect(confirms(r)).toBe(false);
  });
});

describe("workersAIClassifier (binding falso)", () => {
  it("monta a chamada e lê resposta + consumo", async () => {
    let seen: { model: string; input: Record<string, unknown> } | null = null;
    const ai: AiRunner = {
      async run(model, input) {
        seen = { model, input };
        return { response: '{"relacao":"concorda","pontuacao":90,"motivo":"apoia"}', usage: { prompt_tokens: 400, completion_tokens: 30 } };
      },
    };
    const r = await workersAIClassifier(ai).classify(inp("sim"));
    expect(seen!.model).toBe("@cf/google/gemma-4-26b-a4b-it"); // aprovado (16/11/2026)
    expect(seen!.input.temperature).toBe(0);
    expect(seen!.input.chat_template_kwargs).toEqual({ enable_thinking: false }); // raciocínio desligado
    expect(r).toMatchObject({ source: "ia", intent: true, score: 0.9, relation: "concorda", usage: { promptTokens: 400, completionTokens: 30 } });
  });
});

describe("workersAIClassifier (formato OpenAI e parâmetros extras)", () => {
  it("lê `choices` e repassa `extra`", async () => {
    let input: Record<string, unknown> = {};
    const ai: AiRunner = {
      async run(_m, i) {
        input = i;
        return { choices: [{ message: { content: '{"relacao":"contesta","pontuacao":80}' } }], usage: { prompt_tokens: 5, completion_tokens: 2 } };
      },
    };
    const r = await workersAIClassifier(ai, "m", { chat_template_kwargs: { enable_thinking: false } }).classify(inp("não", "contestar"));
    expect(input.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(r).toMatchObject({ intent: true, score: 0.8 });
  });
});

describe("BGE-M3", () => {
  it("cosseno", () => {
    expect(cosine([1, 0], [1, 0])).toBe(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
    expect(() => cosine([1], [1, 2])).toThrow();
  });
  it("aceita `data` ou `response`", async () => {
    const ai: AiRunner = { run: async () => ({ response: [[1, 1], [1, 1]] }) };
    expect(await embeddingSimilarity(ai, "a", "b")).toBeCloseTo(1);
  });
});

describe("banco de casos (rascunho)", () => {
  it("ids únicos", () => expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length));
  it("T06, T08 e D08 seguem como decisivos para a PT-15", () =>
    expect(CASES.filter((c) => c.decisivo).map((c) => c.id)).toEqual(["T06", "T08", "D08"]));
  it("cada intenção tem casos positivos e negativos", () => {
    for (const i of ["concordar", "contestar", "pedir_ajuda", "acusar"] as const) {
      const cs = CASES.filter((c) => c.intent === i);
      expect(cs.some((c) => c.esperado) && cs.some((c) => !c.esperado)).toBe(true);
    }
  });
  it("camada local nunca veta um caso oficial válido", () => {
    for (const c of CASES.filter((c) => c.oficial && c.esperado)) expect(localVetoes(c), c.id).toEqual([]);
  });
  it("fallback local: zero falsos positivos no banco", () => {
    const fp = CASES.filter((c) => !c.esperado && confirms(fallbackClassify(c))).map((c) => c.id);
    expect(fp).toEqual([]);
  });
});
