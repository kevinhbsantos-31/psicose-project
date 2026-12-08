import {
  MAX_MESSAGE_LENGTH, pvsNaoLidos, wordsOf, type ChatMessage, type ClientMessage, type MatchResult, type MonsterId, type Snapshot,
} from "@psicose/rules";
import { useEffect, useRef, useState } from "react";
import { Alert, Animated, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useMovimentoReduzido } from "../atmosfera";
import { AudioControls, useRoomSounds } from "../audio";
import { PREVIEW } from "../config";
import { usePreviewRoom } from "../preview";
import { CANCELLED, useRoom, type Status } from "../room";
import { DIFFICULTY_INFO, useTrainingRoom } from "../training";
import type { Difficulty, MonsterPreference } from "@psicose/rules";
import { Manual } from "../guide";
import { FraseResultado, FrasesCarregamento } from "../frases";
import { devorados, FotoEvento } from "../eventos/FotoEvento";
import { Button, color, ErrorText, Field, font, Muted, Title } from "../ui";

const RESULT_TEXT: Record<MatchResult["reason"], string> = {
  monstro_abandonou: "O Monstro abandonou a partida.",
  monstro_morto: "O Monstro foi morto com o revólver.",
  infeccao: "Os Inocentes que restaram foram infectados.",
  ultimo_inocente: "Só restou um Inocente diante do Monstro.",
};

export const MONSTER_NAME: Record<MonsterId, string> = {
  concordante: "O Concordante", contestador: "O Contestador", silencioso: "O Silencioso", socorro: "O Socorro",
  delator: "O Delator", confidente: "O Confidente", eco: "O Eco", reflexo: "O Reflexo", anfitriao: "O Anfitrião",
  observador: "O Observador",
};

const STATUS_TEXT: Record<Status, string> = {
  conectando: "Conectando…",
  conectado: "Conectado",
  reconectando: "Conexão perdida. Reconectando…",
  encerrado: "Desconectado",
};

const useRoomConnection = PREVIEW ? usePreviewRoom : useRoom; // escolhido uma vez, fora da renderização

export type TrainingSetup = { difficulty: Difficulty; pref: MonsterPreference | null };

export function RoomScreen({ code, onExit, onPlayAgain, training }: { code: string; onExit: () => void; onPlayAgain: () => void; training?: TrainingSetup }) {
  // Treino ou partida oficial: fixo durante a vida da tela (App troca a `key`), então a ordem dos hooks não muda.
  const { snapshot, status, ended, error, send, clearError } = training
    ? useTrainingRoom(code, training.difficulty, training.pref)
    : useRoomConnection(code);
  const [manual, setManual] = useState(false);
  useRoomSounds(snapshot);

  // Matchmaking: a formação falhou (alguém não conectou ou cancelou) → volta para a fila sozinho.
  useEffect(() => {
    if (ended !== CANCELLED) return;
    const t = setTimeout(onPlayAgain, 1500);
    return () => clearTimeout(t);
  }, [ended, onPlayAgain]);

  if (ended) {
    return (
      <View>
        <Title>Partida</Title>
        <Muted>{ended}</Muted>
        <Button title="Voltar" onPress={onExit} />
      </View>
    );
  }

  const result = snapshot?.result;
  return (
    <View style={s.fill}>
      <View style={s.header}>
        <Text style={s.code} accessibilityLabel={`Código da sala ${code.split("").join(" ")}`}>{code}</Text>
        <Text style={[s.status, status === "conectado" && { color: color.ok }]}>{STATUS_TEXT[status]}</Text>
        {snapshot?.spectators ? (
          <Text style={s.status} accessibilityLabel={`${snapshot.spectators} espectador${snapshot.spectators > 1 ? "es" : ""} assistindo, com 3 minutos de atraso`}>
            👁 {snapshot.spectators}
          </Text>
        ) : null}
        <Chip label="Manual" onPress={() => setManual(true)} />
        <AudioControls compact />
      </View>
      {training ? <Muted>Treinamento · {DIFFICULTY_INFO[training.difficulty].label} · não conta para ranking, estatísticas nem recompensas</Muted> : null}
      <Manual open={manual} onClose={() => setManual(false)} role={snapshot?.me?.role ?? null} monster={snapshot?.me?.monster?.type ?? null} />
      <ErrorText>{error}</ErrorText>
      {error ? <Button title="OK" onPress={clearError} /> : null}
      {!snapshot ? (
        <Muted>Carregando a sala…</Muted>
      ) : snapshot.phase === "lobby" ? (
        <Lobby snapshot={snapshot} send={send} />
      ) : snapshot.phase === "encerrada" ? (
        <ScrollView contentContainerStyle={s.fim}>
          <Title>Fim da partida</Title>
          <Text style={s.role} accessibilityRole="header">
            {result?.winner === "inocentes" ? "Os Inocentes venceram" : "O Monstro venceu"}
          </Text>
          <Muted>{result ? RESULT_TEXT[result.reason] : ""}</Muted>
          <FraseResultado snapshot={snapshot} treino={!!training} />
          {result ? (
            <Muted>
              O Monstro era {result.monster.codename}
              {result.monster.type ? `: ${MONSTER_NAME[result.monster.type]}` : ""}.
            </Muted>
          ) : null}
          <MatchNumber snapshot={snapshot} />
          <Button title={training ? "Treinar de novo" : "Jogar de novo"} onPress={onPlayAgain} />
          <Button title="Voltar ao início" onPress={onExit} />
        </ScrollView>
      ) : (
        <Match snapshot={snapshot} send={send} />
      )}
    </View>
  );
}

/** Número da partida: os jogadores informam no grupo para investigarmos os registros técnicos. */
function MatchNumber({ snapshot }: { snapshot: Snapshot }) {
  return snapshot.matchId ? <Muted>Partida nº {snapshot.matchId}</Muted> : null;
}

/** Matchmaking: os 4 foram escolhidos pela fila; a partida começa quando todos conectarem (até 30 s). */
function Lobby({ snapshot, send }: { snapshot: Snapshot; send: Send }) {
  const online = snapshot.seats.filter((x) => x?.online).length;
  return (
    <View style={s.fill}>
      <Title>Preparando a partida</Title>
      <Muted>Jogadores encontrados. Conectados: {online} de {snapshot.maxPlayers}.</Muted>
      <Muted>Os papéis e codinomes são sorteados em segredo quando todos estiverem prontos.</Muted>
      <FrasesCarregamento />
      <Button title="Cancelar" onPress={() => send({ t: "leave" })} />
    </View>
  );
}

type Send = (m: ClientMessage) => void;

/** Relógio de 1 s para contagens regressivas. */
function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Teclado virtual aberto? Com ele aberto, o chat recolhe os painéis para as mensagens ficarem com a maior área possível. */
function useTecladoAberto() {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setAberto(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setAberto(false));
    return () => (show.remove(), hide.remove());
  }, []);
  return aberto;
}

const secondsLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 1000));

const INFECTED = " — Infectado 💀";

function Match({ snapshot, send }: { snapshot: Snapshot; send: Send }) {
  const me = snapshot.me!;
  const now = useNow();
  const [channel, setChannel] = useState<string | null>(null); // null = chat público; senão, codinome do PV
  const [text, setText] = useState("");
  const [picking, setPicking] = useState(false); // Monstro escolhendo a mensagem-isca
  const [bait, setBait] = useState<ChatMessage | null>(null);
  const teclado = useTecladoAberto();
  const lista = useRef<FlatList<ChatMessage>>(null);

  const spectator = !me.alive; // D-55: eliminado só assiste ao chat público
  const ch = spectator ? null : channel;
  // Lista invertida: a mais recente fica embaixo e é onde a conversa abre (índice 0 = última mensagem).
  const visible = snapshot.messages.filter((m) => inChannel(m, ch, me.codename)).reverse();
  // Trocar de conversa (público ↔ PV) sempre abre nas mensagens mais recentes daquela conversa.
  useEffect(() => lista.current?.scrollToOffset({ offset: 0, animated: false }), [ch]);
  // PV novo: a aba de quem escreveu pisca até a conversa ser aberta. Mensagens de antes desta tela não contam.
  const base = useRef(snapshot.messages.reduce((m, x) => Math.max(m, x.seq), -1));
  const [vistos, setVistos] = useState<Record<string, number>>({});
  const ultimaAqui = visible[0]?.seq ?? -1;
  useEffect(() => {
    if (ch !== null && ultimaAqui > (vistos[ch] ?? -1)) setVistos((v) => ({ ...v, [ch]: ultimaAqui }));
  }, [ch, ultimaAqui, vistos]);
  const naoLidos = pvsNaoLidos(snapshot.messages, me.codename, vistos, base.current, ch);
  // PGD-16: infecção pública (o servidor só marca depois dos 2 min do aviso à vítima).
  const eaten = devorados(snapshot.messages);
  const targetGone = ch !== null && !snapshot.players.find((p) => p.codename === ch)?.alive;
  const confirmQuit = () =>
    Alert.alert("Abandonar a partida?", "Você sai definitivamente e não poderá voltar a esta partida.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Abandonar", style: "destructive", onPress: () => send({ t: "leave" }) },
    ]);
  const submit = () => {
    const t = text.trim();
    if (!t || targetGone) return;
    send(ch === null ? { t: "chat", text: t } : { t: "pm", to: ch, text: t });
    setText("");
    Keyboard.dismiss();
    lista.current?.scrollToOffset({ offset: 0, animated: true }); // quem envia quer ver a própria mensagem
  };

  return (
    <View style={s.fill}>
      <Text style={s.role} accessibilityRole="header">
        Você é {me.codename} · {spectator ? "ELIMINADO (espectador)" : me.role === "monstro" ? "MONSTRO" : "INOCENTE"}
      </Text>
      {me.infected ? <Text style={s.alert} accessibilityLiveRegion="assertive">Você foi infectado.</Text> : null}
      {!spectator && !teclado ? <GunPanel snapshot={snapshot} send={send} /> : null}
      {me.monster && !spectator && !teclado ? (
        <MonsterMenu
          snapshot={snapshot} send={send} now={now} bait={bait} picking={picking}
          setPicking={setPicking} clearBait={() => setBait(null)} closePrivate={() => setChannel(null)}
        />
      ) : null}
      {!spectator ? (
        <View style={s.tabs} accessibilityRole="tablist">
          <Tab label="Público" active={ch === null} onPress={() => setChannel(null)} />
          {snapshot.players
            .filter((p) => !p.you)
            .map((p) => (
              <Tab
                key={p.codename}
                label={`${p.codename}${p.infected ? INFECTED : ""}${p.abandoned ? " (saiu)" : eaten.has(p.codename) ? " (devorado)" : !p.alive ? " (morto)" : p.online ? "" : " (off)"}`}
                active={ch === p.codename}
                alerta={naoLidos.has(p.codename)}
                onPress={() => setChannel(p.codename)}
              />
            ))}
        </View>
      ) : null}
      {teclado && !picking ? null : <Muted>
        {picking
          ? "Toque na mensagem que será a isca."
          : ch === null
            ? spectator ? "Você assiste ao chat público." : "Todos veem estas mensagens."
            : targetGone ? `${ch} está fora da partida.` : `Conversa privada com ${ch}.`}
      </Muted>}
      <FlatList
        ref={lista}
        style={[s.fill, s.chat]}
        contentContainerStyle={s.chatContent}
        data={visible}
        inverted
        // Chegou mensagem: se o jogador está no fim, acompanha; se está lendo as antigas, a posição fica onde está.
        maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 120 }}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(m) => String(m.seq)}
        renderItem={({ item }) => (
          <Pressable
            disabled={!picking || !!item.system}
            onPress={() => {
              setBait(item);
              setPicking(false);
            }}
            style={bait?.seq === item.seq ? s.baitMsg : undefined}
          >
            {item.system ? (
              <>
                <Text style={s.system}>{item.text}</Text>
                {item.event ? <FotoEvento event={item.event} players={snapshot.players} /> : null}
              </>
            ) : (
              <Text style={s.msg}>
                <Text style={s.from}>{item.from === me.codename ? "Você" : item.from}</Text>
                {item.infected ? <Text style={s.infected}>{INFECTED}</Text> : null /* D-75: status gravado na mensagem */}
                <Text style={s.from}>: </Text>
                {item.text}
              </Text>
            )}
          </Pressable>
        )}
      />
      {!spectator ? (
        <>
          <View style={s.composer}>
            <Field
              value={text} onChangeText={setText} placeholder={ch === null ? "Mensagem para todos" : `Mensagem para ${ch}`}
              maxLength={MAX_MESSAGE_LENGTH} onSubmitEditing={submit} submitBehavior="blurAndSubmit" returnKeyType="send"
              accessibilityLabel="Mensagem" style={s.input} multiline={false}
            />
            <Pressable
              accessibilityRole="button" accessibilityLabel="Enviar" accessibilityState={{ disabled: !text.trim() || targetGone }}
              disabled={!text.trim() || targetGone} onPress={submit} hitSlop={6}
              style={({ pressed }) => [s.send, (!text.trim() || targetGone) && s.sendOff, pressed && s.sendPressed]}
            >
              <Text style={s.sendText}>Enviar</Text>
            </Pressable>
          </View>
        </>
      ) : null}
      {teclado ? null : <Button title={spectator ? "Sair" : "Abandonar partida"} onPress={confirmQuit} />}
    </View>
  );
}

/** Revólver (D-49). Todos veem os mesmos botões; o servidor decide o resto. */
function GunPanel({ snapshot, send }: { snapshot: Snapshot; send: Send }) {
  const g = snapshot.gun!;
  const mine = g.holder === snapshot.me!.codename;
  const gun = (action: "pegar" | "largar" | "permitir" | "disparar", target?: string) => send({ t: "gun", action, target });
  const shoot = (target: string) =>
    Alert.alert(`Atirar em ${target}?`, "Não há como voltar atrás.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Atirar", style: "destructive", onPress: () => gun("disparar", target) },
    ]);
  return (
    <View style={s.panel}>
      <Text style={s.panelText}>
        Revólver {g.holder ? (mine ? "com você" : `com ${g.holder}`) : "no chão"} · {g.bullets} {g.bullets === 1 ? "bala" : "balas"}
        {g.armed ? " · disparo permitido" : ""}
      </Text>
      <View style={s.row}>
        {!g.holder ? <Chip label="Pegar o revólver" onPress={() => gun("pegar")} /> : null}
        {g.holder && !mine && !g.armed && g.bullets > 0 ? <Chip label="Permitir disparo" onPress={() => gun("permitir")} /> : null}
        {mine && g.armed
          ? snapshot.players.filter((p) => !p.you && p.alive).map((p) => <Chip key={p.codename} label={`Atirar em ${p.codename}`} danger onPress={() => shoot(p.codename)} />)
          : null}
        {mine ? <Chip label="Largar" onPress={() => gun("largar")} /> : null}
      </View>
    </View>
  );
}

type MonsterMenuProps = {
  snapshot: Snapshot; send: Send; now: number; bait: ChatMessage | null; picking: boolean;
  setPicking: (v: boolean) => void; clearBait: () => void; closePrivate: () => void;
};

/** Menu secreto do Monstro (D-54): isca, infectar, infectar a si mesmo. Só o Monstro recebe estes dados. */
function MonsterMenu({ snapshot, send, now, bait, picking, setPicking, clearBait, closePrivate }: MonsterMenuProps) {
  const m = snapshot.me!.monster!;
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState<string | null>(null);

  if (!m.type) {
    return (
      <View style={s.panel}>
        <Text style={s.panelText}>Escolha o seu Monstro (só você vê isto):</Text>
        <View style={s.row}>
          {m.available.map((id) => <Chip key={id} label={MONSTER_NAME[id]} onPress={() => send({ t: "monster", id })} />)}
        </View>
      </View>
    );
  }

  const active = m.attempts.filter((a) => a.status === "ativa");
  const cooldown = secondsLeft(m.cooldownUntil, now);
  const eco = m.type === "eco";
  const needsBait = m.type !== null && m.type !== "anfitriao";
  const words = eco && bait ? [...new Set(wordsOf(bait.text))] : [];
  const targets = snapshot.players.filter(
    // Eco: o alvo é quem escreveu a isca. Isca no PV: só quem está nessa conversa.
    (p) => !p.you && p.alive && !m.infected.includes(p.codename) && (eco ? p.codename === bait?.from : !bait?.to || p.codename === bait.to),
  );
  const infect = (target: string) => {
    send({ t: "infect", target, bait: bait?.seq, word: word ?? undefined });
    // Anfitrião (INFECCAO §3.9): os PVs do Monstro fecham. Só no app do Monstro, para a vítima não perceber.
    if (m.type === "anfitriao") closePrivate();
    clearBait();
    setWord(null);
  };

  return (
    <View style={s.panel}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={s.panelText}>
          {open ? "▾" : "▸"} {MONSTER_NAME[m.type]} · infectados {m.infected.length}/3{cooldown ? ` · recarga ${cooldown}s` : ""}
        </Text>
      </Pressable>
      {active.map((a) => (
        <View key={a.id} style={s.row}>
          <Text style={s.small}>
            Observando {a.target}
            {a.endsAt ? ` · ${secondsLeft(a.endsAt, now)}s` : ""}
            {a.word ? ` · “${a.word}” ${a.count}/4` : ""}
          </Text>
          {a.rule === "eco" ? <Chip label="Cancelar" onPress={() => send({ t: "infect_cancel", id: a.id })} /> : null}
        </View>
      ))}
      {open ? (
        <View>
          {needsBait ? (
            <Chip
              label={picking ? "Toque numa mensagem…" : bait ? `Isca: “${bait.text.slice(0, 40)}”` : eco ? "Isca: mensagem da vítima" : m.type === "silencioso" || m.type === "concordante" || m.type === "contestador" ? "Isca: sua mensagem pública" : "Isca: sua mensagem"}
              active={!!bait}
              onPress={() => setPicking(!picking)}
            />
          ) : null}
          {words.length ? (
            <View style={s.row}>
              {words.map((w) => <Chip key={w} label={w} active={word === w} onPress={() => setWord(w)} />)}
            </View>
          ) : null}
          <Text style={s.small}>Infectar:</Text>
          <View style={s.row}>
            {targets.map((p) => <Chip key={p.codename} label={p.codename} danger disabled={cooldown > 0} onPress={() => infect(p.codename)} />)}
          </View>
          {!m.selfInfected ? <Chip label="Infectar a si mesmo (simulação)" onPress={() => send({ t: "self_infect" })} /> : null}
        </View>
      ) : null}
    </View>
  );
}

function inChannel(m: ChatMessage, channel: string | null, me: string): boolean {
  if (channel === null) return m.to === null;
  return (m.from === me && m.to === channel) || (m.from === channel && m.to === me);
}

function Tab({ label, active, alerta, onPress }: { label: string; active: boolean; alerta?: boolean; onPress: () => void }) {
  const pulso = useRef(new Animated.Value(0)).current;
  const reduzir = useMovimentoReduzido();
  useEffect(() => {
    if (!alerta || reduzir) return pulso.setValue(alerta ? 1 : 0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulso, { toValue: 1, duration: 420, useNativeDriver: true }),
        Animated.timing(pulso, { toValue: 0.15, duration: 420, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [alerta, reduzir, pulso]);
  return (
    <Pressable
      accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={onPress}
      accessibilityLabel={alerta ? `${label}, mensagem privada nova` : label}
      style={[s.tab, active && s.tabActive, alerta && s.tabAlerta]}
    >
      {alerta ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.tabPulso, { opacity: pulso }]} /> : null}
      <Text style={s.tabText}>{alerta ? `✉ ${label}` : label}</Text>
    </Pressable>
  );
}

function Chip({ label, onPress, active, danger, disabled }: { label: string; onPress: () => void; active?: boolean; danger?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={onPress}
      style={[s.tab, active && s.tabActive, danger && s.danger, disabled && s.disabled]}
    >
      <Text style={s.tabText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  fim: { paddingBottom: 24 },
  chat: { marginTop: 4, backgroundColor: "rgba(10,7,5,0.55)", borderRadius: 8, borderWidth: 1, borderColor: "rgba(61,45,32,0.7)" },
  chatContent: { paddingHorizontal: 10, paddingVertical: 6 },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  input: { flex: 1, marginVertical: 0 },
  send: { backgroundColor: color.accent, borderWidth: 1, borderColor: color.accentHi, borderRadius: 6, paddingHorizontal: 16, paddingVertical: 13 },
  sendOff: { opacity: 0.4 },
  sendPressed: { backgroundColor: color.accentHi },
  sendText: { color: color.text, fontSize: 16, fontWeight: "600" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  code: { color: color.text, fontFamily: font.mono, fontSize: 22, fontWeight: "700", letterSpacing: 4 },
  status: { color: color.muted, fontFamily: font.mono, fontSize: 12 },
  seat: { color: color.text, fontSize: 16, backgroundColor: color.panel, borderWidth: 1, borderColor: color.edge, padding: 12, borderRadius: 10, marginVertical: 3 },
  role: {
    color: color.text, fontFamily: font.title, fontSize: 19, letterSpacing: 1, backgroundColor: color.panel, padding: 12, borderRadius: 10,
    borderWidth: 1, borderColor: color.edge, borderBottomWidth: 4, borderBottomColor: color.accent,
  },
  alert: { color: color.text, backgroundColor: color.accent, padding: 10, borderRadius: 8, marginTop: 6, fontWeight: "700", textAlign: "center" },
  panel: { backgroundColor: color.panel, borderWidth: 1, borderColor: color.edge, borderRadius: 10, padding: 8, marginTop: 6 },
  panelText: { color: color.text, fontSize: 14, fontWeight: "700" },
  small: { color: color.muted, fontSize: 13, marginVertical: 2 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  tabs: { flexDirection: "row", flexWrap: "wrap", marginTop: 8 },
  tab: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 6, backgroundColor: color.panel, borderWidth: 1, borderColor: color.edge, margin: 3 },
  tabActive: { backgroundColor: color.accent, borderColor: color.accentHi },
  tabAlerta: { borderColor: "#e04a3a", overflow: "hidden" },
  tabPulso: { backgroundColor: "#b3261e", borderRadius: 5 },
  danger: { borderColor: color.accentHi },
  disabled: { opacity: 0.4 },
  tabText: { color: color.text, fontSize: 14 },
  msg: { color: color.text, fontSize: 15, lineHeight: 21, marginVertical: 3 },
  system: { color: color.muted, fontSize: 14, fontStyle: "italic", marginVertical: 3 },
  baitMsg: { backgroundColor: color.panel, borderLeftWidth: 3, borderLeftColor: color.accent, paddingLeft: 6 },
  from: { fontWeight: "700", color: color.muted },
  infected: { fontWeight: "700", color: color.accent },
});
