// Modo Treinamentos: a partida inteira roda no aparelho (packages/rules/src/training.ts), contra 3 bots.
// Não abre conexão com o servidor nem com o Supabase: nada conta para ranking, estatística, XP ou recompensa.
import {
  createTraining, trainingAct, trainingStep, trainingView, type ClientMessage, type Difficulty, type MonsterPreference,
  type Snapshot, type Training,
} from "@psicose/rules";
import { useCallback, useEffect, useRef, useState } from "react";
import { ERROR_TEXT, type Status } from "./room";

export const DIFFICULTY_INFO: Record<Difficulty, { label: string; text: string }> = {
  facil: { label: "Fácil", text: "Ingênuos e previsíveis. Concordam, repetem palavras e aceitam o privado." },
  normal: { label: "Normal", text: "Equilibrados. Desconfiam de privado insistente e de quem estava perto das vítimas." },
  dificil: { label: "Difícil", text: "Atentos a iscas e manipulação. Evitam privado arriscado e respondem com cautela." },
  extremo: { label: "Extremo", text: "Conhecem os Monstros, quebram padrões de propósito e ligam cada infecção ao culpado." },
};

const ME = "treino-voce";
const rng = (max: number) => Math.floor(Math.random() * max); // treino não é competitivo; o servidor usa RNG criptográfico

/** Mesma interface de useRoom, para a RoomScreen não saber a diferença. */
export function useTrainingRoom(_code: string, difficulty: Difficulty = "normal", pref: MonsterPreference | null = null) {
  const t = useRef<Training | null>(null);
  if (!t.current) {
    const r = createTraining(ME, difficulty, rng, Date.now(), pref);
    if (!r.ok) throw new Error(`treino: ${r.error}`); // só falha se a regra mudar; o erro aparece na tela de diagnóstico
    t.current = r.value;
  }
  const [snapshot, setSnapshot] = useState<Snapshot>(() => trainingView(t.current!, Date.now()));
  const [ended, setEnded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const render = useCallback(() => setSnapshot(trainingView(t.current!, Date.now())), []);

  useEffect(() => {
    const timer = setInterval(() => {
      trainingStep(t.current!, Date.now(), rng);
      render();
    }, 1000);
    return () => clearInterval(timer);
  }, [render]);

  const send = useCallback(
    (m: ClientMessage) => {
      const e = trainingAct(t.current!, ME, m, Date.now());
      if (m.t === "leave") setEnded("Você saiu do treinamento.");
      else if (e) setError(ERROR_TEXT[e]);
      render();
    },
    [render],
  );

  const status: Status = "conectado";
  return { snapshot, status, ended, error, send, clearError: useCallback(() => setError(null), []), contested: [] as number[] };
}
