// Modo prévia (EXPO_PUBLIC_PREVIEW=1): sala simulada no próprio aparelho, usando as MESMAS regras do servidor
// (packages/rules). Não toca no Supabase nem no servidor. Só serve para ver a interface no Expo Go.
import {
  afterMessage, cancelInfect, chooseMonster, createRoom, gunAction, infect, join, leave, postPrivate, postPublic, selfInfect,
  EVENT_TEXT, pendingEvents, setVisual, startMatch, systemMessage, tick, viewFor, type Look,
  type ChatMessage, type ClientMessage, type RoomState, type ServerError, type Snapshot,
} from "@psicose/rules";
import { useCallback, useEffect, useRef, useState } from "react";
import { ERROR_TEXT, type Status } from "./room";

export const PREVIEW_ROOM_CODE = "VHS666";

const ME = "previa-voce";
const BOTS = ["previa-2", "previa-3", "previa-4"];
const BOT_LINES = ["Alguém mais ouviu esse chiado?", "Quem pegou o revólver?", "Eu não confio em ninguém aqui.", "A fita travou de novo..."];
const fakeRng = (max: number) => Math.floor(Math.random() * max); // só na prévia; o servidor usa RNG criptográfico

type Posted = { ok: true; value: { state: RoomState; message: ChatMessage } } | { ok: false; error: string };

export function usePreviewRoom(code: string) {
  const state = useRef<RoomState>(createRoom(code, ME, Date.now()));
  const messages = useRef<ChatMessage[]>([]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const render = useCallback(() => {
    // D-75: fotografias dos acontecimentos, como o servidor faz ao gravar o estado.
    const ev = pendingEvents(state.current, Date.now());
    state.current = ev.state;
    for (const e of ev.events) {
      const posted = systemMessage(state.current, EVENT_TEXT[e.kind](e.alvo), Date.now(), e);
      state.current = posted.state;
      messages.current.push(posted.message);
    }
    setSnapshot(viewFor(state.current, ME, messages.current, new Set([ME, ...BOTS])));
  }, []);

  const apply = useCallback(
    (r: Posted) => {
      if (!r.ok) return setError(ERROR_TEXT[r.error as ServerError] ?? r.error);
      state.current = r.value.state;
      messages.current.push(r.value.message);
      render();
    },
    [render],
  );

  useEffect(() => {
    render();
    const timers: ReturnType<typeof setTimeout>[] = [];
    // Os 3 "jogadores" simulados entram um a um; com o 4º a partida começa sozinha (D-25).
    BOTS.forEach((bot, i) =>
      timers.push(
        setTimeout(() => {
          const r = join(state.current, bot);
          if (!r.ok) return;
          state.current = r.value.state;
          if (state.current.seats.length === 4) {
            // Só na prévia: aparências fixas para ver as fotos. No servidor elas vêm do inventário (perfil_visual).
            const looks: Look[] = ["m1", "f2", "m3", "f4"];
            [ME, ...BOTS].forEach((u, j) => (state.current = setVisual(state.current, u, { look: looks[j]!, skin: null })));
            const s = startMatch(state.current, fakeRng, Date.now());
            if (s.ok) state.current = s.value;
          }
          render();
        }, 1500 * (i + 1)),
      ),
    );
    // Conversa simulada no chat público.
    BOT_LINES.forEach((line, i) =>
      timers.push(setTimeout(() => apply(postPublic(state.current, BOTS[i % BOTS.length]!, line, Date.now())), 7000 + i * 6000)),
    );
    // Para mostrar a tela de fim: se você for Inocente, o Monstro simulado abandona depois de 60 s (D-31).
    timers.push(
      setTimeout(() => {
        const monster = state.current.players.find((p) => p.role === "monstro");
        if (monster && monster.userId !== ME) {
          state.current = leave(state.current, monster.userId);
          render();
        }
      }, 60000),
    );
    return () => timers.forEach(clearTimeout);
  }, [apply, render]);

  const send = useCallback(
    (m: ClientMessage) => {
      const now = Date.now();
      if (m.t === "leave") {
        state.current = leave(state.current, ME);
        setEnded("Você saiu da sala.");
      } else if (m.t === "chat" || m.t === "pm") {
        const r = m.t === "chat" ? postPublic(state.current, ME, m.text, now) : postPrivate(state.current, ME, m.to, m.text, now);
        if (r.ok) r.value.state = afterMessage(r.value.state, r.value.message, now);
        apply(r);
      } else if (m.t === "gun") {
        const r = gunAction(state.current, ME, m.action, m.target, now);
        if (!r.ok) return setError(ERROR_TEXT[r.error]);
        apply({ ok: true, value: systemMessage(r.value.state, r.value.notice, now) });
      } else {
        const r =
          m.t === "monster" ? chooseMonster(state.current, ME, m.id)
          : m.t === "infect" ? infect(state.current, ME, m, messages.current, now)
          : m.t === "infect_cancel" ? cancelInfect(state.current, ME, m.id)
          : selfInfect(state.current, ME, now);
        if (!r.ok) return setError(ERROR_TEXT[r.error]);
        state.current = r.value;
        render();
      }
    },
    [apply, render],
  );

  // Prazos (janelas de infecção, aviso de 2 min), como o alarm do servidor.
  useEffect(() => {
    const t = setInterval(() => {
      state.current = tick(state.current, Date.now());
      render();
    }, 1000);
    return () => clearInterval(t);
  }, [render]);

  const status: Status = "conectado";
  return { snapshot, status, ended, error, send, clearError: useCallback(() => setError(null), []), contested: [] as number[] };
}
