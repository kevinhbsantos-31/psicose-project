import { describe, expect, it } from "vitest";
import {
  ASSINATURA, escolherFrase, FRASES_CARREGAMENTO, FRASES_INOCENTES, FRASES_MONSTRO, FRASES_TREINO, temasCarregamento, temasDoResultado,
  type EventKind, type MatchResult,
} from "../src/index";

const conta = (o: Record<string, readonly string[]>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.length]));
const todas = (o: Record<string, readonly string[]>) => Object.values(o).flat();
const res = (winner: MatchResult["winner"], reason: MatchResult["reason"]): MatchResult => ({ winner, reason, monster: { codename: "Victor", type: "eco" } });
const rng = (max: number) => Math.floor(Math.random() * max);

const CARREG = todas(FRASES_CARREGAMENTO);
const MONSTRO = todas(FRASES_MONSTRO);
const [A, B, C] = [todas(FRASES_INOCENTES.A), todas(FRASES_INOCENTES.B), todas(FRASES_INOCENTES.C)];
const TREINO = [...FRASES_TREINO.derrota, ...FRASES_TREINO.vitoria];

/** Todas as frases que um contexto pode produzir. */
const possiveis = (r: MatchResult, ev: EventKind[], treino = false) => new Set(temasDoResultado(r, ev, treino).flat());

describe("sistema narrativo (D-79)", () => {
  it("quantidades e distribuição por tema", () => {
    expect(conta(FRASES_CARREGAMENTO)).toEqual({ natureza_humana: 14, paranoia: 14, manipulacao: 14, traicao: 14, culpa: 14, predadores: 14, impotencia: 16 });
    expect(conta(FRASES_MONSTRO)).toEqual({
      humilhacao_intelectual: 13, superioridade: 13, marionetes: 13, orgulho_destruido: 13, condenaram: 12, crueldade: 12, proxima_partida: 12, assinatura: 12,
    });
    expect(conta(FRASES_INOCENTES.A)).toEqual({ paranoia: 7, acusacoes: 7, percepcao: 7, confianca: 6, investigacao: 6 });
    expect(conta(FRASES_INOCENTES.B)).toEqual({ vitima_esquecida: 11, negligencia: 11, vitoria_incompleta: 11 });
    expect(conta(FRASES_INOCENTES.C)).toEqual({ suplica_ignorada: 11, culpa_gatilho: 11, falsa_justica: 12 });
    expect([CARREG.length, MONSTRO.length, A.length + B.length + C.length, FRASES_TREINO.derrota.length, FRASES_TREINO.vitoria.length]).toEqual([100, 100, 100, 50, 50]);
  });

  it("nenhuma frase se repete entre bancos, cenários ou temas", () => {
    const all = [...CARREG, ...MONSTRO, ...A, ...B, ...C, ...TREINO, ASSINATURA];
    expect(new Set(all).size).toBe(all.length);
  });

  it("cada situação só usa o seu banco", () => {
    expect(new Set(temasCarregamento().flat())).toEqual(new Set(CARREG));
    const m = possiveis(res("monstro", "infeccao"), []);
    expect([...m].every((f) => MONSTRO.includes(f))).toBe(true);
    expect(FRASES_MONSTRO.condenaram.some((f) => m.has(f))).toBe(false); // sem inocente baleado, sem tema 5
    expect(FRASES_MONSTRO.condenaram.every((f) => possiveis(res("monstro", "ultimo_inocente"), ["baleado"]).has(f))).toBe(true);
    expect(possiveis(res("inocentes", "monstro_morto"), ["monstro_morto"])).toEqual(new Set(A));
    expect(possiveis(res("inocentes", "monstro_morto"), ["devorado", "monstro_morto"])).toEqual(new Set(B));
    expect(possiveis(res("inocentes", "monstro_morto"), ["baleado", "monstro_morto"])).toEqual(new Set(C));
    expect(possiveis(res("inocentes", "monstro_morto"), ["baleado", "devorado"])).toEqual(new Set([...B, ...C]));
    // Abandono: só os temas neutros do cenário A, mesmo que alguém tenha morrido.
    expect(possiveis(res("inocentes", "monstro_abandonou"), ["baleado"])).toEqual(new Set([...FRASES_INOCENTES.A.paranoia, ...FRASES_INOCENTES.A.percepcao]));
    expect(possiveis(res("monstro", "infeccao"), [], true)).toEqual(new Set(FRASES_TREINO.vitoria));
    expect(possiveis(res("inocentes", "monstro_morto"), [], true)).toEqual(new Set(FRASES_TREINO.derrota));
  });

  it("evita as recentes e repete só quando não há alternativa no contexto", () => {
    const temas = temasDoResultado(res("inocentes", "monstro_morto"), ["baleado"]);
    const recentes: string[] = [];
    for (let i = 0; i < C.length; i++) recentes.push(escolherFrase(temas, recentes, rng));
    expect(new Set(recentes).size).toBe(C.length); // percorreu o banco inteiro sem repetir
    expect(C).toContain(escolherFrase(temas, recentes, rng)); // tudo recente: repete, mas dentro do cenário certo
  });
});
