import { CloseCode, type ClientMessage, type QueueMessage, type ServerError, type ServerMessage, type Snapshot, type SpectatorSnapshot, type StatsMessage } from "@psicose/rules";
import { loadPreference } from "./guide";
import PartySocket from "partysocket";
import { AppState } from "react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { config } from "./config";
import { accessToken } from "./supabase";

export const ERROR_TEXT: Record<ServerError, string> = {
  sala_inexistente: "Partida não encontrada.",
  muitas_mensagens: "Muitas mensagens seguidas. Espere alguns segundos.",
  sala_cheia: "A sala já tem 4 jogadores.",
  partida_em_andamento: "A partida já começou.",
  abandonou: "Você abandonou esta partida e não pode voltar.",
  jogadores_insuficientes: "A partida precisa de exatamente 4 jogadores.",
  fora_da_partida: "O chat abre quando a partida começa.",
  mensagem_invalida: "Mensagem vazia ou longa demais (máximo de 500 caracteres).",
  destinatario_invalido: "Destinatário inválido.",
  mensagem_malformada: "Erro de comunicação com o servidor.",
  acao_invalida: "Ação indisponível agora.",
  disparo_negado: "O revólver não dispara nas suas mãos.",
  monstro_nao_escolhido: "Escolha o seu Monstro primeiro.",
  monstro_indisponivel: "Este Monstro ainda não está disponível.",
  em_recarga: "Aguarde a recarga para tentar de novo.",
  alvo_invalido: "Este alvo não pode ser infectado agora.",
  isca_invalida: "Isca inválida para este Monstro.",
  limite_de_tentativas: "Limite de tentativas simultâneas atingido.",
  arbitragem_indisponivel: "A arbitragem abre quando a partida termina.",
  decisao_invalida: "Decisão não encontrada.",
  motivo_invalido: "Explique o motivo (até 500 caracteres).",
  ja_contestada: "Você já contestou esta decisão.",
};

/** A formação pelo matchmaking falhou: o app volta para a fila sozinho. */
export const CANCELLED = "Um dos jogadores não conectou. Voltando para a fila…";

/** Fechamentos definitivos: não adianta reconectar. */
const FINAL_CLOSE: Record<number, string> = {
  [CloseCode.saiu]: "Você saiu da sala.",
  [CloseCode.substituida]: "Esta sala foi aberta em outro aparelho.",
  [CloseCode.sala_inexistente]: ERROR_TEXT.sala_inexistente,
  [CloseCode.sala_cheia]: ERROR_TEXT.sala_cheia,
  [CloseCode.partida_em_andamento]: ERROR_TEXT.partida_em_andamento,
  [CloseCode.abandonou]: ERROR_TEXT.abandonou,
  [CloseCode.partida_cancelada]: CANCELLED,
};

export type Status = "conectando" | "conectado" | "reconectando" | "encerrado";

const socketId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export type QueueState =
  | { kind: "buscando"; waiting: number; since: number | null }
  | { kind: "encontrada"; code: string }
  | { kind: "encerrada"; reason: string };

const QUEUE_CLOSE: Record<number, string> = {
  [CloseCode.fila_expirada]: "Ninguém apareceu em 10 minutos. Tente de novo mais tarde.",
  [CloseCode.fila_substituida]: "Você começou a procurar partida em outro aparelho.",
  [CloseCode.nao_autenticado]: "Sessão expirada. Entre novamente.",
};

/** Fila de matchmaking: enquanto esta tela estiver aberta, o jogador está disponível. Sair dela cancela a busca. */
export function useQueue() {
  const [state, setState] = useState<QueueState>({ kind: "buscando", waiting: 0, since: null });
  useEffect(() => {
    const ws = new PartySocket({
      host: config.serverHost,
      protocol: config.serverSecure ? "wss" : "ws",
      party: "matchmaker",
      room: "global",
      id: socketId(), // sem isto o partysocket chama crypto.randomUUID(), que não existe no Android (Hermes)
      query: async () => ({ token: await accessToken(), pref: (await loadPreference()) ?? "aleatorio" }),
    });
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(String(e.data)) as QueueMessage;
      if (m.t === "matched") {
        ws.close();
        setState({ kind: "encontrada", code: m.code });
      } else setState((s) => (s.kind === "buscando" ? { kind: "buscando", waiting: m.waiting, since: m.since } : s));
    });
    ws.addEventListener("close", (e) => {
      const reason = QUEUE_CLOSE[e.code];
      if (reason) {
        ws.close(); // não reconecta
        setState({ kind: "encerrada", reason });
      }
    });
    return () => ws.close();
  }, []);
  return state;
}

export type Stats = { online: number; playing: number };

/** Presença: enquanto o app está aberto (em primeiro plano) a conta conta como online. Devolve o contador ao vivo. */
export function usePresence(enabled: boolean) {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const ws = new PartySocket({
      host: config.serverHost,
      protocol: config.serverSecure ? "wss" : "ws",
      party: "presence",
      room: "global",
      id: socketId(),
      query: async () => ({ token: await accessToken() }),
    });
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(String(e.data)) as StatsMessage;
      if (m.t === "stats") setStats({ online: m.online, playing: m.playing });
    });
    // Em segundo plano não conta como online.
    const sub = AppState.addEventListener("change", (s) => (s === "active" ? ws.reconnect() : ws.close()));
    return () => {
      sub.remove();
      ws.close();
    };
  }, [enabled]);
  return stats;
}

export type WatchState =
  | { kind: "sorteando" }
  | { kind: "sem_acesso" }
  | { kind: "aviso"; text: string }
  | { kind: "assistindo"; snapshot: SpectatorSnapshot | null };

/** D-72: pede ao servidor uma partida sorteada e assiste com 3 min de atraso. Nada é enviado à sala. */
export function useWatch(round: number) {
  const [state, setState] = useState<WatchState>({ kind: "sorteando" });
  useEffect(() => {
    let ws: PartySocket | null = null;
    let alive = true;
    setState({ kind: "sorteando" });
    (async () => {
      const res = await fetch(`${config.serverUrl}/spectate`, { method: "POST", headers: { authorization: `Bearer ${await accessToken()}` } });
      const body = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
      if (!alive) return;
      if (body.error === "sem_acesso") return setState({ kind: "sem_acesso" });
      if (!body.code) return setState({ kind: "aviso", text: body.error === "sem_partidas" ? "Nenhuma partida em andamento agora. Tente de novo em instantes." : "Não foi possível sortear uma partida." });
      setState({ kind: "assistindo", snapshot: null });
      ws = new PartySocket({
        host: config.serverHost,
        protocol: config.serverSecure ? "wss" : "ws",
        party: "room",
        room: body.code,
        id: socketId(),
        maxRetries: 5,
        query: async () => ({ token: await accessToken(), watch: "1" }),
      });
      ws.addEventListener("message", (e) => {
        const m = JSON.parse(String(e.data)) as ServerMessage;
        if (m.t === "watch") setState({ kind: "assistindo", snapshot: m.snapshot });
      });
      ws.addEventListener("close", (e) => {
        if (FINAL_CLOSE[e.code]) {
          ws?.close();
          setState({ kind: "aviso", text: "A transmissão desta partida terminou." });
        }
      });
    })().catch(() => alive && setState({ kind: "aviso", text: "Sem conexão com o servidor." }));
    return () => {
      alive = false;
      ws?.close();
    };
  }, [round]);
  return state;
}

/** Conexão com a sala. Reconecta sozinha (com token renovado) até um fechamento definitivo. */
export function useRoom(code: string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<Status>("conectando");
  const [ended, setEnded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [contested, setContested] = useState<number[]>([]);
  const socket = useRef<PartySocket | null>(null);

  useEffect(() => {
    const ws = new PartySocket({
      host: config.serverHost,
      protocol: config.serverSecure ? "wss" : "ws",
      party: "room",
      room: code,
      // Sem isto o partysocket chama crypto.randomUUID(), que não existe no Android (Hermes) e derrubava a sala.
      id: socketId(),
      query: async () => ({ token: await accessToken() }), // a preferência já foi para a sala pela fila
    });
    socket.current = ws;
    ws.addEventListener("open", () => setStatus("conectado"));
    ws.addEventListener("close", (e) => {
      const reason = FINAL_CLOSE[e.code];
      if (reason) {
        ws.close(); // interrompe a reconexão automática
        setStatus("encerrado");
        setEnded(reason);
      } else {
        setStatus("reconectando");
      }
    });
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(String(e.data)) as ServerMessage;
      if (m.t === "snapshot") setSnapshot(m.snapshot);
      else if (m.t === "msg")
        setSnapshot((s) => (s && !s.messages.some((x) => x.seq === m.message.seq) ? { ...s, messages: [...s.messages, m.message] } : s));
      else if (m.t === "contested") setContested((c) => [...c, m.attempt]);
      else if (m.t === "error") setError(ERROR_TEXT[m.error] ?? m.error);
    });
    return () => ws.close();
  }, [code]);

  const send = useCallback((m: ClientMessage) => socket.current?.send(JSON.stringify(m)), []);
  const clearError = useCallback(() => setError(null), []);
  return { snapshot, status, ended, error, send, clearError, contested };
}
