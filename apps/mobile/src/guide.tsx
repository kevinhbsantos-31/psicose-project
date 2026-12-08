// Beta (16/11/2026): vídeo de abertura, tutorial, preferência de Monstro e manuais dentro do app.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { IMPLEMENTED_MONSTERS, type MonsterId, type MonsterPreference } from "@psicose/rules";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { pagesFor } from "./manual-content";
import { Button, color, font, Muted, Title } from "./ui";

const INTRO_KEY = "psicose.intro_visto";
const INTRO_MAX_MS = 25_000;
const TUTORIAL_KEY = "psicose.tutorial_visto";
export const PREF_KEY = "psicose.preferencia_monstro";

const get = (k: string) => AsyncStorage.getItem(k).catch(() => null);
const set = (k: string, v: string) => AsyncStorage.setItem(k, v).catch(() => undefined);

export const MONSTER_LABEL: Record<MonsterId, string> = {
  concordante: "O Concordante", contestador: "O Contestador", silencioso: "O Silencioso", socorro: "O Socorro",
  delator: "O Delator", confidente: "O Confidente", eco: "O Eco", reflexo: "O Reflexo", anfitriao: "O Anfitrião",
  observador: "O Observador",
};

/** Vídeo de abertura: na 1ª vez assiste inteiro; depois pode pular. */
export function IntroVideo({ onDone }: { onDone: () => void }) {
  const [seen, setSeen] = useState<boolean | null>(null);
  const player = useVideoPlayer(require("../assets/intro.mp4"));
  useEffect(() => {
    get(INTRO_KEY).then((v) => setSeen(v === "1"));
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      set(INTRO_KEY, "1");
      onDone();
    };
    const end = player.addListener("playToEnd", finish);
    // Nunca prende o jogador: erro de reprodução segue direto; e o vídeo tem 20 s, então em 25 s segue de qualquer jeito.
    const status = player.addListener("statusChange", ({ status: st2 }) => st2 === "error" && finish());
    const timer = setTimeout(finish, INTRO_MAX_MS);
    player.play();
    return () => {
      end.remove();
      status.remove();
      clearTimeout(timer);
    };
  }, [player, onDone]);
  return (
    <View style={st.video}>
      <VideoView player={player} style={st.fill} contentFit="contain" nativeControls={false} surfaceType="textureView" />
      {seen ? (
        <Pressable style={st.skip} onPress={onDone} accessibilityRole="button" accessibilityLabel="Pular vídeo">
          <Text style={st.skipText}>Pular ▸</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const TUTORIAL: [string, string][] = [
  ["Entrar numa partida", "Toque em Jogar. O jogo procura outros 3 jogadores e monta a partida sozinho. Mantenha a tela aberta enquanto procura; dá para cancelar a busca."],
  ["Quatro jogadores", "Um de vocês é sorteado em segredo como Monstro; os outros três são Inocentes. Todos jogam com codinomes, sem nomes reais."],
  ["Sua preferência de Monstro", "Antes de tocar em Jogar, escolha qual Monstro você quer usar se for sorteado (ou Aleatório). Ninguém fica sabendo da sua escolha. O Manual explica cada um."],
  ["Chats", "O chat Público é visto por todos. As abas com codinomes são conversas privadas (PV) só entre vocês dois. Nada pode ser apagado."],
  ["Instruções a qualquer hora", "Toque em \"Manual\" no topo da sala para consultar as regras sem sair da partida."],
];

/** Tutorial curto: aparece na 1ª entrada; pode pular e rever pelo botão "Como jogar". */
export function useTutorial() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    get(TUTORIAL_KEY).then((v) => v !== "1" && setOpen(true));
  }, []);
  const close = () => {
    set(TUTORIAL_KEY, "1");
    setOpen(false);
  };
  return { open, show: () => setOpen(true), close };
}

export function Tutorial({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [title, body] = TUTORIAL[i]!;
  const last = i === TUTORIAL.length - 1;
  const finish = () => {
    setI(0);
    onClose();
  };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={finish}>
      <View style={st.backdrop}>
        <View style={st.card}>
          <Muted>{i + 1} de {TUTORIAL.length}</Muted>
          <Title>{title}</Title>
          <Text style={st.body}>{body}</Text>
          <Button title={last ? "Começar" : "Próximo"} onPress={() => (last ? finish() : setI(i + 1))} />
          {!last ? <Button title="Pular tutorial" onPress={finish} /> : null}
        </View>
      </View>
    </Modal>
  );
}

/** Preferência de Monstro (secreta). `onChange` também avisa a sala, quando já está no lobby. */
export function usePreference() {
  const [pref, setPref] = useState<MonsterPreference>("aleatorio");
  useEffect(() => {
    get(PREF_KEY).then((v) => v && setPref(v as MonsterPreference));
  }, []);
  return [pref, (p: MonsterPreference) => { setPref(p); set(PREF_KEY, p); }] as const;
}

export const loadPreference = () => get(PREF_KEY);

export function PreferencePicker({ value, onChange }: { value: MonsterPreference; onChange: (p: MonsterPreference) => void }) {
  const options: MonsterPreference[] = ["aleatorio", ...IMPLEMENTED_MONSTERS];
  return (
    <View>
      <Muted>Se você for o Monstro, quer ser (segredo seu):</Muted>
      <View style={st.wrap}>
        {options.map((o) => (
          <Pressable key={o} onPress={() => onChange(o)} style={[st.chip, value === o && st.chipOn]} accessibilityRole="radio" accessibilityState={{ selected: value === o }}>
            <Text style={st.chipText}>{o === "aleatorio" ? "Aleatório" : MONSTER_LABEL[o]}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// ——— Manuais (conteúdo em manual-content.ts) ———

/** Manual na sala: cada um vê só o que pode ver. O Monstro vê só a página do Monstro dele. */
export function Manual({ open, onClose, role, monster }: { open: boolean; onClose: () => void; role: "monstro" | "inocente" | null; monster: MonsterId | null }) {
  const pages = pagesFor(role, monster);
  const [i, setI] = useState(0);
  const page = pages[Math.min(i, pages.length - 1)]!;
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={st.manual}>
        <View style={st.wrap}>
          {pages.map((p, k) => (
            <Pressable key={p.title} onPress={() => setI(k)} style={[st.chip, page === p && st.chipOn]} accessibilityRole="tab">
              <Text style={st.chipText}>{p.title}</Text>
            </Pressable>
          ))}
        </View>
        {role === "monstro" && !monster ? <Muted>Escolha seu Monstro no painel para ver as instruções dele.</Muted> : null}
        <ScrollView style={st.fill}>
          <Title>{page.title}</Title>
          {page.sections.map(([h, b]) => (
            <View key={h} style={st.section}>
              <Text style={st.h}>{h}</Text>
              <Text style={st.body}>{b}</Text>
            </View>
          ))}
        </ScrollView>
        <Button title="Fechar" onPress={onClose} />
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  video: { flex: 1, backgroundColor: "#000" },
  skip: { position: "absolute", right: 16, bottom: 40, backgroundColor: "rgba(0,0,0,0.6)", borderColor: color.edge, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10 },
  skipText: { color: color.text, fontSize: 16, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "center", padding: 16 },
  card: { backgroundColor: color.panel, borderColor: color.edge, borderWidth: 1, padding: 16, gap: 8 },
  manual: { flex: 1, backgroundColor: color.bg, padding: 16, paddingTop: 40 },
  body: { color: color.text, fontSize: 15, lineHeight: 21 },
  h: { color: color.accentHi, fontFamily: font.title, fontSize: 16, fontWeight: "700" },
  section: { marginBottom: 12 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginVertical: 6 },
  chip: { borderColor: color.edge, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  chipOn: { backgroundColor: color.accent, borderColor: color.accentHi },
  chipText: { color: color.text, fontSize: 13 },
});
