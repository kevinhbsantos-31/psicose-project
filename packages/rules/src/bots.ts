/**
 * Bots do modo Treinamentos. Existem só no treino: nunca entram em salas do servidor.
 * Cada bot é um Inocente que enxerga apenas o próprio Snapshot (o mesmo que um humano veria): não sabe quem é o Monstro.
 * A dificuldade muda o COMPORTAMENTO (o que ele percebe, como responde, quando desconfia, quando atira),
 * nunca a regra de infecção: quem decide se uma mensagem infecta é o motor oficial (match.ts + semantic.ts).
 */
import { wordsOf } from "./match";
import type { ClientMessage } from "./protocol";
import type { Rng } from "./random";
import { CODENAMES_F, type ChatMessage, type Snapshot } from "./room";

export type Difficulty = "facil" | "normal" | "dificil" | "extremo";
export const DIFFICULTIES: readonly Difficulty[] = ["facil", "normal", "dificil", "extremo"];

/** Sinais de comportamento suspeito que um bot consegue perceber. */
type Signal = "privado" | "vitima" | "isca" | "palavra" | "revolver" | "acusador";

export interface BotProfile {
  /** Intervalo da fala espontânea no chat público (ms). */
  chatEvery: [number, number];
  /** "Digitação" antes de responder (ms). */
  replyDelay: [number, number];
  /** Chance de responder ao que foi dirigido a ele. */
  answer: number;
  /** Chance de responder de forma direta ("Sim, concordo" / "Não, …") em vez de cautelosa. */
  direct: number;
  /** Chance de repetir a palavra principal da mensagem recebida. */
  echo: number;
  /** Chance de puxar conversa privada por iniciativa própria. */
  initiatePm: number;
  /** Chance de pedir ajuda quando está com medo ou é acusado. */
  askHelp: number;
  /** Chance de atender um pedido público para ir ao privado. */
  obeyPrivate: number;
  /** Chance de permitir um disparo sem desconfiar do alvo. */
  permitBlind: number;
  notices: readonly Signal[];
  /** Peso de cada sinal percebido. */
  sharp: number;
  /** Quanto as acusações dos outros mudam a própria desconfiança (efeito manada). */
  herd: number;
  /** Desconfiança a partir da qual recusa privado, acusa em público e pega o revólver. */
  wary: number;
  accuse: number;
  shoot: number;
  /** 0: ingênuo. 1: conhece o Manual e evita privado arriscado. 2: também quebra o silêncio e não repete palavras de propósito. */
  counters: 0 | 1 | 2;
  /** Sabe que a infecção só aparece 2 min depois e procura o responsável na janela certa. */
  precise: boolean;
}

const SEC = 1000;
export const BOT_PROFILES: Record<Difficulty, BotProfile> = {
  facil: {
    chatEvery: [70 * SEC, 120 * SEC], replyDelay: [2 * SEC, 5 * SEC], answer: 0.95, direct: 0.9, echo: 0.6, initiatePm: 0.25,
    askHelp: 0.6, obeyPrivate: 0.9, permitBlind: 0.6, notices: [], sharp: 0.5, herd: 1, wary: 2, accuse: 0.35, shoot: 0.5,
    counters: 0, precise: false,
  },
  normal: {
    chatEvery: [45 * SEC, 80 * SEC], replyDelay: [3 * SEC, 7 * SEC], answer: 0.8, direct: 0.55, echo: 0.3, initiatePm: 0.1,
    askHelp: 0.3, obeyPrivate: 0.5, permitBlind: 0.25, notices: ["privado", "vitima"], sharp: 1, herd: 0.6, wary: 0.55,
    accuse: 0.5, shoot: 0.65, counters: 0, precise: false,
  },
  dificil: {
    chatEvery: [30 * SEC, 55 * SEC], replyDelay: [3 * SEC, 8 * SEC], answer: 0.7, direct: 0.25, echo: 0.1, initiatePm: 0.03,
    askHelp: 0.1, obeyPrivate: 0.1, permitBlind: 0.05, notices: ["privado", "vitima", "isca", "revolver"], sharp: 1.3, herd: 0.35,
    wary: 0.35, accuse: 0.6, shoot: 0.7, counters: 1, precise: false,
  },
  extremo: {
    chatEvery: [25 * SEC, 45 * SEC], replyDelay: [3 * SEC, 9 * SEC], answer: 0.6, direct: 0.08, echo: 0, initiatePm: 0,
    askHelp: 0.03, obeyPrivate: 0, permitBlind: 0, notices: ["privado", "vitima", "isca", "palavra", "revolver", "acusador"],
    sharp: 1.6, herd: 0.15, wary: 0.2, accuse: 0.7, shoot: 0.75, counters: 2, precise: true,
  },
};

/** Memória de um bot entre um passo e outro. */
export interface BotMind {
  seen: number;
  suspicion: Record<string, number>;
  /** Vítima → quem interagiu com ela → quando (para ligar uma infecção a quem a provocou). */
  touch: Record<string, Record<string, number>>;
  infectedSeen: string[];
  fear: number;
  nextChatAt: number;
  busyUntil: number;
  used: string[];
  gunAt: number | null;
  claim: string | null;
  armedSince: number | null;
  flags: string[];
  /** Portador do revólver → alvo que ele pediu em público. */
  requests: Record<string, string>;
  permitted: string | null;
  lastPublic: { who: string; at: number } | null;
  alert: string | null;
}

export interface BotAction {
  at: number;
  msg: ClientMessage;
}

export function createMind(profile: BotProfile, now: number, rng: Rng): BotMind {
  return {
    seen: 0, suspicion: {}, touch: {}, infectedSeen: [], fear: 0, nextChatAt: now + between(rng, 8 * SEC, profile.chatEvery[0]),
    busyUntil: 0, used: [], gunAt: null, claim: null, armedSince: null, flags: [], requests: {}, permitted: null, lastPublic: null, alert: null,
  };
}

const between = (rng: Rng, a: number, b: number) => a + rng(Math.max(1, b - a + 1));
const chance = (rng: Rng, p: number) => rng(1000) < p * 1000;
const lower = (t: string) => t.normalize("NFC").toLocaleLowerCase("pt-BR");

const ACCUSE_WORDS = /monstr|suspeit|culpad|mentind/u;
const FISHING = /concordam|n[ãa]o acham|\bné\b|certo\?|algu[ée]m (concorda|discorda)|o que (voc[êe]s|vcs) acham/u;
const ASK_PRIVATE = /privad|\bpv\b|particular|inbox/u;
const ASK_REPEAT = /repet|\bdiga\b|\bfala\b|escrev/u;
const GUN_REQUEST = /atirar n[oa] (\p{L}+)/u;
const STOPWORDS = new Set(["você", "voce", "vocês", "isso", "aqui", "agora", "acho", "alguém", "alguem", "porque", "quem", "para", "mais", "muito", "estou", "está", "esta", "sobre", "então", "entao", "ainda", "nada", "tudo", "mesmo", "também", "tambem", "pelo", "pela", "esse", "essa", "este", "aquele"]);

// Falas. {x} = codinome; {o} = artigo (o/a); {n} = no/na.
// Direta = intenção clara (o classificador oficial reconhece); cautelosa = sem concordar, contestar, acusar ou pedir ajuda.
const LINES = {
  agree: ["Sim, concordo.", "Concordo com você, {x}.", "Verdade, faz sentido.", "Exato, também acho.", "Com certeza."],
  disagree: ["Não, isso não faz sentido.", "Discordo, {x}.", "Mentira. Não acredito nisso."],
  cautious: [
    "Pode ser. Ainda estou observando.", "Por que você diz isso, {x}?", "Hm. Vamos com calma.", "Ainda não tenho certeza de nada.",
    "Interessante. Anotado.", "Prefiro esperar mais um pouco antes de opinar.", "Cada um aqui tem um motivo para falar.",
  ],
  defendDirect: ["Não, eu sou inocente!", "Mentira! Não sou eu."],
  defendCalm: ["Eu sou inocente. Olhem o que eu fiz até agora.", "Acusar sem prova só ajuda quem está escondido."],
  help: ["Alguém pode me ajudar? Estou com medo.", "Preciso de ajuda, sério.", "Me ajudem, por favor."],
  accuse: ["Eu acho que {o} {x} é o monstro.", "Tenho quase certeza: {o} {x} é o monstro.", "Fiquem de olho {n} {x}. Acho que {o} {x} é o monstro."],
  refusePm: ["{x} está me chamando no privado. Prefiro conversar aqui no público.", "Prefiro conversar aqui no público, sem privado."],
  complyPm: ["Oi, {x}. O que foi?", "Estou aqui. Pode falar."],
  initiatePm: ["Ei, {x}. Posso confiar em você?", "{x}, você está desconfiando de alguém?"],
  chatter: [
    "Alguém mais ouviu esse chiado?", "A fita travou de novo...", "Esse lugar me dá arrepios.", "Quem está mais quieto até agora?",
    "Vamos prestar atenção em quem fala pouco.", "Ninguém aqui me parece confiável.", "Estou de olho em todo mundo.",
    "A luz piscou de novo.", "Quanto tempo a gente ainda tem?",
  ],
  infected: ["Estou com uma sensação estranha...", "Alguma coisa entrou em mim. Lembrem de quem falou comigo."],
  takeGun: ["Peguei o revólver. Quero atirar {n} {x}. Alguém permite?"],
  dropGun: ["Ninguém permitiu. Larguei o revólver."],
  armedIdle: ["{x} recebeu permissão e não atirou. Estranho, o revólver não dispara na mão do Monstro."],
};

const article = (c: string) => ((CODENAMES_F as readonly string[]).includes(c) ? "a" : "o");

/** Escolhe uma fala que o bot não usou há pouco (sem roteiro repetitivo). */
function line(mind: BotMind, bank: readonly string[], rng: Rng, x = ""): string {
  const fresh = bank.filter((l) => !mind.used.includes(l));
  const l = (fresh.length ? fresh : bank)[rng((fresh.length ? fresh : bank).length)]!;
  mind.used = [...mind.used, l].slice(-12);
  return l.replaceAll("{x}", x).replaceAll("{o}", article(x)).replaceAll("{n}", `n${article(x)}`);
}

/**
 * Um passo de raciocínio: lê o que é novo no Snapshot do bot, atualiza a desconfiança e devolve as próximas ações.
 * As ações passam pelas mesmas validações de regra que as de um jogador humano.
 */
export function botStep(mind: BotMind, view: Snapshot, p: BotProfile, now: number, rng: Rng): BotAction[] {
  const me = view.me;
  if (view.phase !== "partida" || !me || !me.alive) return [];
  const myName = me.codename;
  const alive = view.players.filter((x) => !x.you && x.alive).map((x) => x.codename);
  const all = view.players.map((x) => x.codename);
  const notice = (s: Signal) => p.notices.includes(s);
  const sus = (c: string) => (mind.suspicion[c] ??= rng(10) / 100); // começa com um pouco de ruído
  const bump = (c: string, v: number) => {
    if (c && c !== myName) mind.suspicion[c] = Math.min(1.5, Math.max(0, sus(c) + v));
  };
  const once = (key: string) => (mind.flags.includes(key) ? false : (mind.flags.push(key), true));

  // 1. Mensagens novas.
  let reply: ChatMessage | null = null;
  for (const m of view.messages) {
    if (m.seq <= mind.seen) continue;
    mind.seen = m.seq;
    if (m.system || m.from === myName) continue;
    const text = lower(m.text);
    const w = wordsOf(m.text);
    const mentioned = all.filter((c) => c !== m.from && w.includes(lower(c)));
    const mentionsMe = mentioned.includes(myName);
    const touch = (victim: string, actor: string) => ((mind.touch[victim] ??= {})[actor] = m.at);

    if (m.to !== null) {
      touch(myName, m.from);
      if (notice("privado")) bump(m.from, 0.08 * p.sharp);
    } else {
      for (const c of mentioned) touch(c, m.from);
      // Quem fala logo depois de alguém provavelmente responde a ele.
      if (mind.lastPublic && mind.lastPublic.who !== m.from && m.at - mind.lastPublic.at < 40 * SEC) touch(m.from, mind.lastPublic.who);
      mind.lastPublic = { who: m.from, at: m.at };
      if (FISHING.test(text) && notice("isca")) bump(m.from, 0.06 * p.sharp);
      if (ACCUSE_WORDS.test(text)) {
        for (const t of mentioned) {
          if (notice("acusador") && sus(t) < 0.2) bump(m.from, 0.05 * p.sharp); // acusação sem base também é sinal
          bump(t, 0.25 * p.herd);
        }
      }
      const g = GUN_REQUEST.exec(text);
      const target = g ? all.find((c) => lower(c) === g[1]) : undefined;
      if (target) mind.requests[m.from] = target;
      // Conhece o Silencioso: quando parece ser isca para ele, fala em público logo.
      if (p.counters === 2 && (mentionsMe || FISHING.test(text))) mind.nextChatAt = Math.min(mind.nextChatAt, m.at + between(rng, 15 * SEC, 35 * SEC));
    }
    if ((mentionsMe || m.to === myName) && ASK_REPEAT.test(text) && notice("palavra")) bump(m.from, 0.08 * p.sharp);
    if (!reply && (m.to === myName || mentionsMe || (m.text.trim().endsWith("?") && chance(rng, 0.35)))) reply = m;
  }

  // 2. Infecções que ficaram públicas: quem interagiu com a vítima fica suspeito.
  for (const x of view.players) {
    if (!x.infected || mind.infectedSeen.includes(x.codename)) continue;
    mind.infectedSeen.push(x.codename);
    mind.fear += 0.3;
    if (!notice("vitima")) continue;
    for (const [actor, at] of Object.entries(mind.touch[x.codename] ?? {})) {
      const age = now - at;
      // Preciso: a vítima só é avisada 2 min depois; a causa está entre ~1,5 e 4 min atrás.
      if (p.precise ? age >= 90 * SEC && age <= 240 * SEC : age <= 360 * SEC) bump(actor, (p.precise ? 0.45 : 0.25) * p.sharp);
    }
  }

  // 3. Portador com permissão que não atira: o Monstro nunca consegue disparar (GDD §4).
  const gun = view.gun;
  if (gun?.holder && gun.holder !== myName && gun.armed) {
    mind.armedSince ??= now;
    if (notice("revolver") && now - mind.armedSince > 20 * SEC && once(`armado:${gun.holder}:${gun.bullets}`)) {
      bump(gun.holder, 0.6 * p.sharp);
      if (p.counters >= 1) mind.alert = line(mind, LINES.armedIdle, rng, gun.holder);
    }
  } else mind.armedSince = null;

  if (now < mind.busyUntil) return [];
  const out: BotAction[] = [];
  const act = (msg: ClientMessage, delay: number) => {
    const at = now + delay;
    mind.busyUntil = at + 2 * SEC;
    out.push({ at, msg });
  };
  const say = (text: string, to: string | null, delay = between(rng, p.replyDelay[0], p.replyDelay[1])) =>
    act(to ? { t: "pm", to, text } : { t: "chat", text }, delay);
  const top = alive.reduce<string | null>((best, c) => (best === null || sus(c) > sus(best) ? c : best), null);

  // 4. Revólver na mão: atira se tiver permissão; larga se ninguém permitir.
  if (gun?.holder === myName) {
    mind.gunAt ??= now;
    const target = mind.claim && alive.includes(mind.claim) ? mind.claim : top;
    if (gun.armed && target) {
      mind.claim = null;
      act({ t: "gun", action: "disparar", target }, between(rng, 2 * SEC, 4 * SEC));
      return out;
    }
    if (now - mind.gunAt > 60 * SEC) {
      mind.gunAt = null;
      act({ t: "gun", action: "largar" }, SEC);
      say(line(mind, LINES.dropGun, rng), null, 2 * SEC);
      return out;
    }
  } else mind.gunAt = null;

  // 5. Resposta ao que foi dito a ele.
  if (reply && chance(rng, p.answer)) {
    const r = compose(mind, reply, myName, p, rng, sus);
    if (r) {
      say(r.text, r.to);
      return out;
    }
  }

  // 6. Alerta público pendente.
  if (mind.alert) {
    say(mind.alert, null);
    mind.alert = null;
    return out;
  }

  // 7. Alguém pediu permissão para atirar.
  if (gun?.holder && gun.holder !== myName && !gun.armed && gun.bullets > 0) {
    const target = mind.requests[gun.holder];
    const key = `${gun.holder}:${gun.bullets}`;
    if (target && target !== myName && mind.permitted !== key) {
      mind.permitted = key;
      const trusts = sus(gun.holder) < p.wary && sus(target) >= p.shoot * 0.8 && (!p.precise || target === top);
      if (trusts || chance(rng, p.permitBlind)) {
        act({ t: "gun", action: "permitir" }, between(rng, 3 * SEC, 8 * SEC));
        return out;
      }
    }
  }

  // 8. Desconfiança alta: pega o revólver e diz em quem quer atirar.
  if (gun && !gun.holder && gun.bullets > 0 && top && sus(top) >= p.shoot && chance(rng, 0.5)) {
    mind.claim = top;
    act({ t: "gun", action: "pegar" }, between(rng, 2 * SEC, 5 * SEC));
    say(line(mind, LINES.takeGun, rng, top), null, between(rng, 6 * SEC, 8 * SEC));
    return out;
  }

  // 9. Fala espontânea.
  if (now >= mind.nextChatAt) {
    mind.nextChatAt = now + between(rng, p.chatEvery[0], p.chatEvery[1]);
    if (me.infected && once("infectado")) say(line(mind, LINES.infected, rng), null);
    else if (top && sus(top) >= p.accuse) say(line(mind, LINES.accuse, rng, top), null);
    else if (mind.fear >= 0.3 && chance(rng, p.askHelp)) {
      mind.fear -= 0.2;
      say(line(mind, LINES.help, rng), null);
    } else if (alive.length && chance(rng, p.initiatePm)) {
      const to = alive[rng(alive.length)]!;
      if (sus(to) < p.wary) say(line(mind, LINES.initiatePm, rng, to), to);
    } else say(line(mind, LINES.chatter, rng), null);
  }
  return out;
}

/** Resposta a uma mensagem: canal, tom e conteúdo dependem da dificuldade e da desconfiança sobre quem falou. */
function compose(
  mind: BotMind, m: ChatMessage, myName: string, p: BotProfile, rng: Rng, sus: (c: string) => number,
): { text: string; to: string | null } | null {
  const x = m.from;
  const text = lower(m.text);
  const pm = m.to !== null;
  const mentionsMe = wordsOf(m.text).includes(lower(myName));
  const sx = sus(x);

  // Privado com quem ele desconfia: recusa em público (quem conhece o Manual) ou ignora.
  if (pm && sx >= p.wary) return p.counters >= 1 ? { text: line(mind, LINES.refusePm, rng, x), to: null } : null;
  if (!pm && mentionsMe && ASK_PRIVATE.test(text)) {
    if (sx < p.wary && chance(rng, p.obeyPrivate)) return { text: line(mind, LINES.complyPm, rng, x), to: x };
    if (p.counters >= 1) return { text: line(mind, LINES.refusePm, rng, x), to: null };
  }
  if (mentionsMe && ACCUSE_WORDS.test(text)) {
    mind.fear += 0.2;
    if (chance(rng, p.askHelp)) return { text: line(mind, LINES.help, rng), to: null };
    return { text: line(mind, chance(rng, p.direct) ? LINES.defendDirect : LINES.defendCalm, rng), to: null };
  }
  let out = line(mind, chance(rng, p.direct) ? (sx < 0.4 ? LINES.agree : LINES.disagree) : LINES.cautious, rng, x);
  if (chance(rng, p.echo)) {
    const w = wordsOf(m.text).filter((y) => y.length >= 4 && !STOPWORDS.has(y) && y !== lower(myName)).sort((a, b) => b.length - a.length)[0];
    if (w) out = `${w[0]!.toLocaleUpperCase("pt-BR")}${w.slice(1)}? ${out}`;
  }
  return { text: out, to: pm ? x : null };
}
