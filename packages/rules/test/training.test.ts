import { describe, expect, it } from "vitest";
import {
  createTraining, DIFFICULTIES, trainingAct, trainingStep, trainingView, TRAINING_BOTS,
  type Difficulty, type MonsterId, type Result, type Training,
} from "../src/index";

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

/** RNG determinístico (LCG) para as simulações. */
const seeded = (seed: number) => {
  let s = seed >>> 0 || 1;
  return (max: number) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return Math.floor((s / 2 ** 32) * max);
  };
};

type Script = (t: Training, target: string) => { bait: string; word?: string };
const SCRIPTS: Partial<Record<MonsterId, Script>> = {
  concordante: (_t, v) => ({ bait: `${v}, esse lugar é estranho, não acham?` }),
  anfitriao: (_t, v) => ({ bait: `${v}, me chama no privado, preciso te contar uma coisa.` }),
  contestador: (_t, v) => ({ bait: `${v}, você está mentindo, eu sei que é o monstro.` }),
};

/** Monstro roteirizado: a cada 40 s, isca pública dirigida a um alvo e tentativa de infecção contra ele. */
function play(difficulty: Difficulty, monster: MonsterId, seed: number, minutes = 12) {
  const rng = seeded(seed);
  const t = must(createTraining("eu", difficulty, rng, 0, monster));
  let attempts = 0;
  let next = 10_000;
  for (let now = 0; now < minutes * 60_000 && t.state.phase === "partida"; now += 1000) {
    trainingStep(t, now, rng);
    if (t.state.phase !== "partida" || now < next || now < t.state.cooldownUntil || t.state.attempts.some((a) => a.status === "ativa")) continue;
    if (!t.state.players.find((p) => p.userId === "eu")!.alive) break;
    const targets = t.state.players.filter((p) => p.role === "inocente" && p.alive && p.infectedAt === null);
    const v = targets[rng(targets.length)];
    if (!v) break;
    expect(trainingAct(t, "eu", { t: "chat", text: SCRIPTS[monster]!(t, v.codename).bait }, now)).toBeNull();
    const bait = t.messages.at(-1)!;
    if (trainingAct(t, "eu", { t: "infect", target: v.codename, bait: monster === "anfitriao" ? undefined : bait.seq }, now) === null) attempts++;
    next = now + 40_000;
  }
  const infected = t.state.attempts.filter((a) => a.status === "sucesso").length;
  return { t, attempts, infected };
}

const total = (d: Difficulty, m: MonsterId) => {
  let infected = 0, attempts = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const r = play(d, m, seed);
    infected += r.infected;
    attempts += r.attempts;
  }
  return { infected, attempts, rate: attempts ? infected / attempts : 0 };
};

describe("modo Treinamentos", () => {
  it("começa direto na partida: você é o Monstro contra 3 bots Inocentes, sem número de partida", () => {
    const t = must(createTraining("eu", "normal", seeded(7), 0, "eco"));
    const v = trainingView(t, 0);
    expect(v.phase).toBe("partida");
    expect(v.me?.role).toBe("monstro");
    expect(v.me?.monster?.type).toBe("eco");
    expect(v.players).toHaveLength(4);
    expect(t.state.players.filter((p) => p.role === "inocente").map((p) => p.userId).sort()).toEqual([...TRAINING_BOTS].sort());
    expect(v.matchId).toBeNull(); // nada de arbitragem, ranking ou registro
  });

  it("sem preferência, o Monstro é escolhido na partida (D-52)", () => {
    const t = must(createTraining("eu", "facil", seeded(3), 0));
    expect(trainingView(t, 0).me?.monster?.type).toBeNull();
    expect(trainingAct(t, "eu", { t: "monster", id: "silencioso" }, 0)).toBeNull();
    expect(trainingAct(t, "eu", { t: "contest", attempt: 1, reason: "x" }, 0)).toBe("acao_invalida");
  });

  it("os bots conversam, reagem e não repetem a mesma fala em sequência", () => {
    const { t } = play("normal", "concordante", 5, 6);
    const fromBots = t.messages.filter((m) => !m.system && m.from !== t.state.players.find((p) => p.userId === "eu")!.codename);
    expect(fromBots.length).toBeGreaterThan(5);
    for (const name of new Set(fromBots.map((m) => m.from))) {
      const mine = fromBots.filter((m) => m.from === name).map((m) => m.text);
      mine.forEach((text, i) => i > 0 && expect(text).not.toBe(mine[i - 1]));
    }
  });

  it.each(["concordante", "anfitriao", "contestador"] as MonsterId[])("%s: quanto maior a dificuldade, mais difícil infectar", (m) => {
    const r = Object.fromEntries(DIFFICULTIES.map((d) => [d, total(d, m)])) as Record<Difficulty, ReturnType<typeof total>>;
    expect(r.facil.infected).toBeGreaterThan(0);
    expect(r.facil.rate).toBeGreaterThan(r.dificil.rate);
    expect(r.normal.rate).toBeGreaterThanOrEqual(r.extremo.rate);
    expect(r.extremo.rate).toBeLessThan(0.2);
  });

  it("no Extremo os bots recusam o privado e ligam a infecção a quem a provocou", () => {
    const { t } = play("extremo", "anfitriao", 2, 10);
    expect(t.messages.some((m) => !m.system && m.to === null && /privado/.test(m.text) && m.from !== "")).toBe(true);
    const monster = t.state.players.find((p) => p.userId === "eu")!.codename;
    const minds = Object.values(t.minds);
    expect(minds.some((mind) => Object.entries(mind.suspicion).sort((a, b) => b[1] - a[1])[0]?.[0] === monster)).toBe(true);
  });

  it("no Fácil o Monstro consegue manipular: acusações repetidas fazem os bots atirarem num inocente", () => {
    let shotInnocent = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const rng = seeded(seed);
      const t = must(createTraining("eu", "facil", rng, 0, "silencioso"));
      const scapegoat = t.state.players.find((p) => p.role === "inocente")!.codename;
      const art = ["Morgana", "Evelyn", "Esther", "Helena"].includes(scapegoat) ? "a" : "o";
      for (let now = 0; now < 8 * 60_000 && t.state.phase === "partida"; now += 1000) {
        trainingStep(t, now, rng);
        if (now % 30_000 === 0 && now > 0) trainingAct(t, "eu", { t: "chat", text: `Eu acho que ${art} ${scapegoat} é o monstro.` }, now);
      }
      if (t.state.players.some((p) => p.role === "inocente" && p.cause === "tiro")) shotInnocent++;
    }
    expect(shotInnocent).toBeGreaterThan(0);
  });
});
