import { describe, expect, it } from "vitest";
import { pvsNaoLidos, type ChatMessage } from "../src";

const pm = (seq: number, from: string, to: string | null): ChatMessage => ({ seq, at: 0, from, to, text: "oi" });

describe("pvsNaoLidos", () => {
  const msgs = [pm(1, "Corvo", "Eu"), pm(2, "Eu", "Corvo"), pm(3, "Lobo", null), pm(4, "Lobo", "Eu"), pm(5, "Corvo", "Outro")];

  it("marca quem me escreveu no privado depois da base", () => {
    expect([...pvsNaoLidos(msgs, "Eu", {}, 0, null)].sort()).toEqual(["Corvo", "Lobo"]);
  });
  it("ignora mensagens anteriores à abertura da tela e as já vistas", () => {
    expect([...pvsNaoLidos(msgs, "Eu", {}, 3, null)]).toEqual(["Lobo"]);
    expect([...pvsNaoLidos(msgs, "Eu", { Lobo: 4 }, 0, null)]).toEqual(["Corvo"]);
  });
  it("a conversa aberta, o público, as minhas e as de outros nunca piscam", () => {
    expect([...pvsNaoLidos(msgs, "Eu", {}, 0, "Corvo")]).toEqual(["Lobo"]);
    expect(pvsNaoLidos([pm(1, "Eu", "Lobo"), pm(2, "Lobo", null), { ...pm(3, "", "Eu"), system: true }], "Eu", {}, 0, null).size).toBe(0);
  });
});
