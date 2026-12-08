import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { AudioControls } from "../audio";
import { Manual, PreferencePicker, Tutorial, usePreference, useTutorial } from "../guide";
import type { Stats } from "../room";
import { LOOKS, MySkins, useVisual } from "../skins";
import { supabase } from "../supabase";
import { Button, color, font, Logo, Muted } from "../ui";
import { DIFFICULTIES, type Difficulty, type MonsterPreference } from "@psicose/rules";
import { DIFFICULTY_INFO } from "../training";

// Silhueta e ícones: os mesmos desenhos do painel do site (apps/web/public/js/painel.js), convertidos em PNG.
const FIGURE = require("../../assets/painel/silhueta.png");
const ICON: Record<string, ImageSourcePropType> = {
  perfil: require("../../assets/painel/icone-perfil.png"),
  estatisticas: require("../../assets/painel/icone-estatisticas.png"),
  ranking: require("../../assets/painel/icone-ranking.png"),
  conquistas: require("../../assets/painel/icone-conquistas.png"),
  inventario: require("../../assets/painel/icone-inventario.png"),
  monstros: require("../../assets/painel/icone-monstros.png"),
  skins: require("../../assets/painel/icone-skins.png"),
  config: require("../../assets/painel/icone-config.png"),
  ajuda: require("../../assets/painel/icone-ajuda.png"),
  manual: require("../../assets/painel/icone-manual.png"),
  som: require("../../assets/painel/icone-som.png"),
};

type SectionId = "treino" | "perfil" | "estatisticas" | "ranking" | "conquistas" | "inventario" | "monstros" | "skins" | "config" | "som";
// Mesma ordem e nomes do painel do site.
const MENU: { id: SectionId; label: string }[] = [
  { id: "perfil", label: "Perfil" },
  { id: "estatisticas", label: "Estatísticas" },
  { id: "ranking", label: "Ranking" },
  { id: "conquistas", label: "Conquistas" },
  { id: "inventario", label: "Inventário" },
  { id: "monstros", label: "Meus Monstros" },
  { id: "skins", label: "Minhas Skins" },
  { id: "config", label: "Configurações" },
];

/** Painel principal. Matchmaking: não há salas por código; "Jogar" coloca o jogador na fila e o servidor forma a partida. */
export function HomeScreen({ onPlay, onWatch, onTrain, onPreviewSignOut, stats }: {
  onPlay: () => void; onWatch?: () => void; onTrain?: (difficulty: Difficulty, pref: MonsterPreference) => void; onPreviewSignOut?: () => void; stats?: Stats | null;
}) {
  const [pref, setPref] = usePreference();
  const tutorial = useTutorial();
  const [manual, setManual] = useState(false);
  const [open, setOpen] = useState<SectionId | null>(null);
  const [menuOpen, setMenuOpen] = useState(false); // menu recolhido por padrão: a skin fica em destaque
  const [email, setEmail] = useState<string | null>(null);
  const visual = useVisual(!onPreviewSignOut); // prévia: sem Supabase
  const signOut = () => (onPreviewSignOut ? onPreviewSignOut() : supabase.auth.signOut());

  useEffect(() => {
    if (onPreviewSignOut) return; // prévia: sem Supabase
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null)).catch(() => undefined);
  }, [onPreviewSignOut]);

  const body: Record<SectionId, ReactNode> = {
    treino: (
      <>
        <Text style={s.p}>Treine como Monstro contra 3 bots. Nada aqui conta para ranking, estatísticas ou recompensas.</Text>
        <Muted>Monstro: o escolhido em "Meus Monstros" ({pref === "aleatorio" ? "aleatório" : pref}).</Muted>
        {DIFFICULTIES.map((d) => (
          <View key={d}>
            <Button title={DIFFICULTY_INFO[d].label} onPress={() => { setOpen(null); onTrain?.(d, pref); }} />
            <Muted>{DIFFICULTY_INFO[d].text}</Muted>
          </View>
        ))}
      </>
    ),
    perfil: (
      <>
        <Text style={s.p}>Conta conectada{email ? `: ${email}` : onPreviewSignOut ? " (prévia)" : ""}.</Text>
        <Muted>{visual.look ? `Aparência: ${LOOKS[visual.look].label}. Troque no site, em Painel › Perfil.` : "A aparência escolhida no site aparece aqui quando a conta do site estiver ligada ao app."}</Muted>
        <Button title="Sair da conta" onPress={signOut} />
      </>
    ),
    estatisticas: (
      <>
        <Text style={s.p}>Agora: {stats ? `${stats.online} online · ${stats.playing} jogando` : "conectando…"}</Text>
        <Muted>Sem partidas registradas. O histórico entre partidas ainda não é salvo (D-30).</Muted>
      </>
    ),
    ranking: <Muted>Ainda não há resultados reais: o histórico de partidas não é registrado no beta (D-30). Os critérios propostos estão no site.</Muted>,
    conquistas: <Muted>As conquistas ainda não foram definidas.</Muted>,
    inventario: <Muted>O inventário (Monstros, skins e documentos) ainda não foi implementado no app.</Muted>,
    monstros: <PreferencePicker value={pref} onChange={setPref} />,
    skins: <MySkins visual={visual} />,
    config: (
      <>
        <AudioControls />
        <Button title="Sair da conta" onPress={signOut} />
      </>
    ),
    som: <AudioControls />,
  };
  const title = open === "som" ? "Som" : open === "treino" ? "Treinamento" : MENU.find((m) => m.id === open)?.label;

  return (
    <View style={s.root}>
      <Scene />
      <Image source={visual.look ? LOOKS[visual.look].full : FIGURE} style={s.figure} resizeMode="contain" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />

      <View style={s.top}>
        <View style={s.logo}><Logo maxWidth={150} /></View>
        <View style={s.icons}>
          <IconButton icon="ajuda" label="Como jogar" onPress={tutorial.show} />
          <IconButton icon="manual" label="Manual" onPress={() => setManual(true)} />
          <IconButton icon="som" label="Som" onPress={() => setOpen("som")} />
        </View>
      </View>

      <Pressable
        onPress={() => setMenuOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: menuOpen }}
        accessibilityLabel={menuOpen ? "Fechar menu" : "Abrir menu"}
        style={({ pressed }) => [s.toggle, pressed && { opacity: 0.8 }]}
      >
        <Text style={s.toggleText}>{menuOpen ? "▾ MENU" : "▸ MENU"}</Text>
      </Pressable>
      {menuOpen ? (
        <ScrollView style={s.menu} contentContainerStyle={s.menuContent} showsVerticalScrollIndicator={false}>
          {MENU.map((m) => (
            <Plank key={m.id} icon={m.id} label={m.label} active={open === m.id} onPress={() => setOpen(m.id)} />
          ))}
        </ScrollView>
      ) : null}

      <View style={s.bottom}>
        <View style={s.side}>
          {onTrain ? <SideButton title="TREINAR" onPress={() => setOpen("treino")} /> : null}
          {onTrain ? <Text style={s.sub}>Treine suas caçadas.</Text> : null}
        </View>
        <View style={s.main}><PlayButton onPress={onPlay} /></View>
        <View style={s.side}>
          {onWatch ? <SideButton title="ASSISTIR UMA PARTIDA" label="Assistir uma partida" onPress={onWatch} /> : null}
        </View>
      </View>

      <Modal visible={open !== null} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <View style={s.backdrop}>
          <View style={s.sheet}>
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle} accessibilityRole="header">{title}</Text>
              <Pressable onPress={() => setOpen(null)} accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={12}>
                <Text style={s.close}>×</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={s.sheetBody}>{open ? body[open] : null}</ScrollView>
          </View>
        </View>
      </Modal>
      <Tutorial open={tutorial.open} onClose={tutorial.close} />
      <Manual open={manual} onClose={() => setManual(false)} role={null} monster={null} />
    </View>
  );
}

/** Fundo: luz âmbar fraca, vinheta e névoa que se move devagar. */
function Scene() {
  const drift = useLoop(26000);
  const x = drift.interpolate({ inputRange: [0, 1], outputRange: [-30, 30] });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[s.blob, { top: -120, right: -140, width: 420, height: 420, backgroundColor: "rgba(100,73,47,0.22)" }]} />
      <View style={[s.blob, { top: 70, right: 40, width: 70, height: 70, backgroundColor: "rgba(235,224,203,0.10)" }]} />
      <View style={[s.blob, { bottom: 40, right: -80, width: 300, height: 220, backgroundColor: "rgba(122,20,20,0.16)" }]} />
      <Animated.View style={[s.fog, { transform: [{ translateX: x }] }]} />
      <Animated.View style={[s.fog, s.fog2, { transform: [{ translateX: Animated.multiply(x, -1) }] }]} />
    </View>
  );
}

function useLoop(ms: number) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [v, ms]);
  return v;
}

function Medal({ icon, size = 34, active }: { icon: string; size?: number; active?: boolean }) {
  return (
    <View style={[s.medal, { width: size, height: size, borderRadius: size / 2 }, active && s.medalActive]}>
      <Image source={ICON[icon]} style={{ width: size * 0.55, height: size * 0.55 }} />
    </View>
  );
}

function Plank({ icon, label, active, onPress }: { icon: string; label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.plankWrap, pressed && { transform: [{ translateX: 3 }] }]}>
      <View style={[s.plank, active && s.plankActive]}>
        <Medal icon={icon} active={active} />
        <Text style={s.plankText} numberOfLines={1}>{label.toUpperCase()}</Text>
      </View>
      <View style={[s.notch, active && s.notchActive]} />
    </Pressable>
  );
}

function IconButton({ icon, label, onPress }: { icon: string; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      <Medal icon={icon} size={38} />
    </Pressable>
  );
}

/** TREINAR e ASSISTIR: mesma placa do JOGAR, menor e sem o brilho pulsando. */
function SideButton({ title, label, onPress }: { title: string; label?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? title} style={({ pressed }) => [s.sideFrame, pressed && { transform: [{ translateY: 2 }] }]}>
      {({ pressed }) => (
        <View style={[s.sideFace, pressed && { backgroundColor: "#4a1210" }]}>
          <Text style={s.sideText} numberOfLines={2} adjustsFontSizeToFit>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** JOGAR: placa de madeira com cantos de metal e brilho vermelho pulsando. */
function PlayButton({ onPress }: { onPress: () => void }) {
  const pulse = useLoop(1600);
  return (
    <View>
      <Animated.View pointerEvents="none" style={[s.playGlow, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] }) }]} />
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Jogar" style={({ pressed }) => [s.playFrame, pressed && { transform: [{ translateY: 2 }] }]}>
        {({ pressed }) => (
          <View style={[s.play, pressed && { backgroundColor: color.accentHi }]}>
            {[s.rivetTL, s.rivetTR, s.rivetBL, s.rivetBR].map((r, i) => <View key={i} style={[s.rivet, r]} />)}
            <Text style={s.playText}>JOGAR</Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, marginHorizontal: -16, marginBottom: -16, overflow: "hidden", backgroundColor: "#0b0806" },
  blob: { position: "absolute", borderRadius: 999 },
  fog: { position: "absolute", left: -60, right: -60, bottom: 90, height: 140, borderRadius: 999, backgroundColor: "rgba(182,167,140,0.06)" },
  fog2: { bottom: 190, height: 100, backgroundColor: "rgba(182,167,140,0.04)" },
  figure: { position: "absolute", alignSelf: "center", bottom: 118, width: "88%", height: "66%", opacity: 0.97 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", paddingHorizontal: 12, paddingTop: 4 },
  logo: { transform: [{ rotate: "-1.5deg" }], borderWidth: 2, borderColor: "#d9ccb2", borderRadius: 12, overflow: "hidden", height: 104 },
  icons: { flexDirection: "row", gap: 6, padding: 5, borderRadius: 8, borderWidth: 1, borderColor: color.edge, backgroundColor: "#1f1610" },
  toggle: { alignSelf: "flex-start", marginTop: 10, marginLeft: 12, paddingVertical: 6, paddingHorizontal: 12, backgroundColor: "#2e2218", borderWidth: 1, borderColor: "#4b3726", borderRadius: 4 },
  toggleText: { color: color.text, fontFamily: font.title, fontSize: 15, letterSpacing: 1.5 },
  menu: { flexGrow: 0, flexShrink: 1, marginTop: 8, marginBottom: 190 },
  menuContent: { paddingLeft: 12, paddingBottom: 8, gap: 8 },
  plankWrap: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", width: "66%" },
  plank: {
    flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 46, paddingVertical: 5, paddingLeft: 5, paddingRight: 8,
    backgroundColor: "#2e2218", borderWidth: 1, borderRightWidth: 0, borderColor: "#4b3726",
  },
  plankActive: { backgroundColor: "#4a1210", borderColor: color.accentHi },
  notch: { width: 0, height: 0, borderTopWidth: 23, borderBottomWidth: 23, borderLeftWidth: 11, borderTopColor: "transparent", borderBottomColor: "transparent", borderLeftColor: "#2e2218" },
  notchActive: { borderLeftColor: "#4a1210" },
  plankText: { flexShrink: 1, color: color.text, fontFamily: font.title, fontSize: 15, letterSpacing: 1.2, textShadowColor: "#000", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  medal: { alignItems: "center", justifyContent: "center", backgroundColor: "#2a1f16", borderWidth: 2, borderColor: "#64492f" },
  medalActive: { borderColor: color.accentHi },
  bottom: { position: "absolute", left: 10, right: 10, bottom: 14, flexDirection: "row", alignItems: "flex-start", gap: 8 },
  main: { flex: 1.35 },
  side: { flex: 1, paddingTop: 8 },
  sub: { color: color.muted, fontSize: 11, textAlign: "center", marginTop: 5, fontStyle: "italic" },
  sideFrame: { borderWidth: 3, borderColor: "#33251a", borderRadius: 5, backgroundColor: "#64492f", padding: 2 },
  sideFace: { backgroundColor: "#2e2218", borderWidth: 1, borderColor: "#4b3726", borderRadius: 3, minHeight: 52, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  sideText: { color: color.text, fontFamily: font.title, fontSize: 14, letterSpacing: 1.2, textAlign: "center" },
  playGlow: { position: "absolute", left: -6, right: -6, top: -6, bottom: -6, borderRadius: 10, backgroundColor: "rgba(163,32,28,0.45)" },
  playFrame: { borderWidth: 5, borderColor: "#33251a", borderRadius: 6, backgroundColor: "#64492f", padding: 2 },
  play: { backgroundColor: "#5a1310", borderWidth: 2, borderColor: color.accentHi, borderRadius: 3, paddingVertical: 12, alignItems: "center" },
  playText: { color: color.text, fontFamily: font.title, fontSize: 30, letterSpacing: 4, textShadowColor: color.accentHi, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 10 },
  rivet: { position: "absolute", width: 5, height: 5, borderRadius: 3, backgroundColor: "#8a7a66" },
  rivetTL: { top: 6, left: 6 },
  rivetTR: { top: 6, right: 6 },
  rivetBL: { bottom: 6, left: 6 },
  rivetBR: { bottom: 6, right: 6 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", padding: 14 },
  sheet: { maxHeight: "86%", backgroundColor: "#1d1510", borderWidth: 1, borderColor: color.edge, borderTopWidth: 3, borderTopColor: color.accent, borderRadius: 4 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.edge },
  sheetTitle: { color: color.text, fontFamily: font.title, fontSize: 22, letterSpacing: 1 },
  close: { color: color.muted, fontSize: 30, lineHeight: 30 },
  sheetBody: { padding: 16 },
  p: { color: color.text, fontSize: 15, marginBottom: 6 },
});
