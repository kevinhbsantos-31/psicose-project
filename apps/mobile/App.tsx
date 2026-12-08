import type { Session } from "@supabase/supabase-js";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Atmosfera } from "./src/atmosfera";
import { useFonts } from "expo-font";
import { ARQUIVO_FONTE_FRASE, FONTE_FRASE } from "./src/frases";
import { initAudio, setAmbient } from "./src/audio";
import { missingConfig, PREVIEW } from "./src/config";
import { IntroVideo } from "./src/guide";
import { KreativeSignature } from "./src/kreative";
import { HomeScreen } from "./src/screens/HomeScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import { QueueScreen } from "./src/screens/QueueScreen";
import { RoomScreen, type TrainingSetup } from "./src/screens/RoomScreen";
import { usePresence } from "./src/room";
import { SpectatorScreen } from "./src/screens/SpectatorScreen";
import { PREVIEW_ROOM_CODE } from "./src/preview";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { KEEP_SIGNED_IN, supabase } from "./src/supabase";
import { color, Muted, Title } from "./src/ui";

export default function App() {
  useFonts({ [FONTE_FRASE]: ARQUIVO_FONTE_FRASE }); // não bloqueia a abertura: até carregar, as frases usam a serifa do sistema
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [previewIn, setPreviewIn] = useState(false);
  const [room, setRoom] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [watching, setWatching] = useState(false);
  // Modo Treinamentos: local, sem servidor (src/training.ts). `round` troca a key para recomeçar do zero.
  const [training, setTraining] = useState<(TrainingSetup & { round: number }) | null>(null);
  const train = useCallback((difficulty: TrainingSetup["difficulty"], pref: TrainingSetup["pref"]) => setTraining({ difficulty, pref, round: Date.now() }), []);
  const trainAgain = useCallback(() => setTraining((t) => (t ? { ...t, round: Date.now() } : t)), []);
  const stopTraining = useCallback(() => setTraining(null), []);
  const trainingScreen = training ? (
    <RoomScreen key={`treino-${training.round}`} code="TREINO" training={training} onExit={stopTraining} onPlayAgain={trainAgain} />
  ) : null;
  const play = useCallback(() => (PREVIEW ? setRoom(PREVIEW_ROOM_CODE) : setSearching(true)), []);
  const matched = useCallback((code: string) => {
    setSearching(false);
    setRoom(code);
  }, []);
  const goHome = useCallback(() => setRoom(null), []);
  const playAgain = useCallback(() => {
    setRoom(null);
    play();
  }, [play]);
  const [intro, setIntro] = useState(true);
  const endIntro = useCallback(() => {
    setIntro(false);
    setAmbient("lobby"); // a música do menu começa depois do vídeo de abertura
  }, []);

  useEffect(() => {
    initAudio();
  }, []);

  useEffect(() => {
    if (PREVIEW) return; // prévia: sem Supabase
    AsyncStorage.getItem(KEEP_SIGNED_IN)
      .then((keep) => (keep === "0" ? supabase.auth.signOut({ scope: "local" }) : undefined))
      .catch(() => undefined)
      .then(() => supabase.auth.getSession())
      .then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const stats = usePresence(!PREVIEW && missingConfig.length === 0 && !!session);

  if (intro) return <IntroVideo onDone={endIntro} />;

  let content;
  let signed = false; // assinatura Kreative Vision só nas telas de entrada e menu
  if (PREVIEW) {
    signed = (!room && !training) || !previewIn;
    content = !previewIn ? (
      <LoginScreen onPreviewSignIn={() => setPreviewIn(true)} />
    ) : trainingScreen ? (
      trainingScreen
    ) : room ? (
      <RoomScreen key={room} code={room} onExit={goHome} onPlayAgain={playAgain} />
    ) : (
      <HomeScreen onPlay={play} onTrain={train} onPreviewSignOut={() => setPreviewIn(false)} />
    );
  } else if (missingConfig.length > 0) {
    content = (
      <View>
        <Title>Configuração ausente</Title>
        <Muted>Defina em apps/mobile/.env: {missingConfig.join(", ")}</Muted>
      </View>
    );
  } else if (session === undefined) {
    content = <Muted>Carregando…</Muted>;
  } else if (!session) {
    signed = true;
    content = <LoginScreen />;
  } else if (trainingScreen) {
    content = trainingScreen;
  } else if (room) {
    content = <RoomScreen key={room} code={room} onExit={goHome} onPlayAgain={playAgain} />;
  } else if (watching) {
    content = <SpectatorScreen onExit={() => setWatching(false)} />;
  } else if (searching) {
    content = <QueueScreen onMatched={matched} onCancel={() => setSearching(false)} />;
  } else {
    signed = true;
    content = <HomeScreen onPlay={play} onWatch={() => setWatching(true)} onTrain={train} stats={stats} />;
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.root}>
        <Atmosfera />
        <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          {PREVIEW ? <Text style={s.banner}>PRÉVIA — dados simulados, sem servidor</Text> : null}
          <View style={s.page}>
            <View style={s.fill}>{content}</View>
            {signed ? <KreativeSignature /> : null}
          </View>
          <StatusBar style="light" />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  fill: { flex: 1 }, // transparente: o cenário (Atmosfera) aparece atrás das telas
  page: { flex: 1, padding: 16 },
  banner: { color: color.text, backgroundColor: color.accent, fontSize: 12, fontWeight: "700", textAlign: "center", paddingVertical: 4 },
});
