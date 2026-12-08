// Frases narrativas (D-79): composição cinematográfica (imagem no alto, frase escrita devagar logo abaixo, sangue escorrendo).
// Banco e cenário vêm de packages/rules (frases.ts); aqui só fica a apresentação e o histórico de frases recentes.
// Ritmo inspirado no vídeo de referência do proprietário: entra do escuro, escreve letra a letra, o sangue escorre, volta ao escuro.
import { ASSINATURA, escolherFrase, temasCarregamento, temasDoResultado, type MonsterId, type Snapshot } from "@psicose/rules";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { isLoaded } from "expo-font";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Image, StyleSheet, Text, useWindowDimensions, View, type ImageSourcePropType } from "react-native";
import { useMovimentoReduzido } from "./atmosfera";
import { MONSTROS } from "./eventos/cenas";
import { font, Muted } from "./ui";

const KEY = "psicose.frases.recentes";
const MAX_RECENTES = 80; // por aparelho (= por jogador no celular dele)
const rng = (max: number) => Math.floor(Math.random() * max);
const VINHETA = require("../assets/atmosfera/vinheta.png");
const IMAGENS = Object.values(MONSTROS) as ImageSourcePropType[];
/** Pirata One (SIL OFL 1.1, assets/fonts/PirataOne-OFL.txt): gótica das frases de carregamento e de resultado. Carregada em App.tsx. */
export const FONTE_FRASE = "PirataOne";
export const ARQUIVO_FONTE_FRASE = require("../assets/fonts/PirataOne-Regular.ttf");
const PROPORCAO_ARTE = 600 / 877; // largura/altura das artes dos Monstros

// Tempos (ms). Escrita: ~22 letras/s, limitada para frases longas não demorarem demais.
const ENTRADA = 1400;
const POR_LETRA = 45;
const ESCRITA_MIN = 2200;
const ESCRITA_MAX = 5200;
const SEGURA = 3200;
const SAIDA = 1300;
const RASTRO = 4; // últimas letras ainda "secando" (meio transparentes)

let recentes: string[] = [];
const carregado = AsyncStorage.getItem(KEY)
  .then((raw) => (recentes = raw ? (JSON.parse(raw) as string[]) : []))
  .catch(() => (recentes = []));

function lembrar(frase: string) {
  recentes = [...recentes.filter((f) => f !== frase), frase].slice(-MAX_RECENTES);
  AsyncStorage.setItem(KEY, JSON.stringify(recentes)).catch(() => undefined);
}

/** "#rrggbb" + transparência (texto aninhado no RN não aceita opacity, só cor). */
const comAlfa = (hex: string, a: number) => hex + Math.round(a * 255).toString(16).padStart(2, "0");

type Cena = { frase: string; imagem: ImageSourcePropType | null; id: number };

/**
 * Composição única: imagem (sai do escuro com zoom lento) e, logo abaixo, a frase escrita letra a letra.
 * `onFim` (loop do carregamento): chamada depois que a cena volta ao escuro.
 */
function CenaFrase({ cena, onFim, cor = "#a3201c" }: { cena: Cena; onFim?: () => void; cor?: string }) {
  const { width, height } = useWindowDimensions();
  const reduzir = useMovimentoReduzido();
  const luz = useRef(new Animated.Value(0)).current; // 0 escuro → 1 visível
  const zoom = useRef(new Animated.Value(0)).current;
  const sangue = useRef(new Animated.Value(0)).current;
  const [n, setN] = useState(0); // letras escritas
  const total = cena.frase.length;
  const gotas = useMemo(
    () => Array.from({ length: 6 }, (_, i) => ({ x: 8 + i * 15 + rng(9), y: 35 + rng(50), h: 14 + rng(34), w: 2 + rng(2) })),
    [cena.id],
  );

  useEffect(() => {
    let vivo = true;
    const timers: ReturnType<typeof setTimeout | typeof setInterval>[] = [];
    luz.setValue(0);
    zoom.setValue(0);
    sangue.setValue(0);
    if (reduzir) {
      // Sem movimento: tudo aparece de uma vez, sem animação.
      setN(total);
      luz.setValue(1);
      sangue.setValue(1);
      if (onFim) timers.push(setTimeout(() => vivo && onFim(), 7000));
      return () => timers.forEach(clearTimeout);
    }
    setN(0);
    const escrita = Math.min(ESCRITA_MAX, Math.max(ESCRITA_MIN, total * POR_LETRA));
    const passo = escrita / total;
    Animated.timing(luz, { toValue: 1, duration: ENTRADA, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    Animated.timing(zoom, { toValue: 1, duration: ENTRADA + escrita + SEGURA + SAIDA, easing: Easing.linear, useNativeDriver: true }).start();
    timers.push(
      setTimeout(() => {
        const inicio = Date.now();
        const t = setInterval(() => {
          const k = Math.min(total, Math.ceil((Date.now() - inicio) / passo));
          setN(k);
          if (k >= total) {
            clearInterval(t);
            Animated.timing(sangue, { toValue: 1, duration: 2200, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
            if (onFim) {
              timers.push(
                setTimeout(() => {
                  Animated.timing(luz, { toValue: 0, duration: SAIDA, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(
                    ({ finished }) => finished && vivo && timers.push(setTimeout(onFim, 450)),
                  );
                }, SEGURA),
              );
            }
          }
        }, 40);
        timers.push(t);
      }, ENTRADA * 0.6),
    );
    return () => {
      vivo = false;
      timers.forEach((t) => (clearTimeout(t), clearInterval(t)));
      luz.stopAnimation();
      zoom.stopAnimation();
      sangue.stopAnimation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a cena (id) define o ciclo inteiro
  }, [cena.id, reduzir]);

  // Mesma proporção da arte (600×877): a imagem aparece inteira, sem corte, e sempre do mesmo tamanho.
  const imgH = Math.round(Math.min(width * 0.62 / PROPORCAO_ARTE, height * 0.32));
  const imgW = Math.round(imgH * PROPORCAO_ARTE);
  const escala = zoom.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1] }); // zoom leve: não esconde a borda da arte
  const sobe = luz.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
  // Letras recém-escritas ainda meio transparentes: a frase "se forma" em vez de pular.
  const firme = Math.max(0, n - RASTRO);
  const rastro = cena.frase.slice(firme, n).split("");

  return (
    <View style={s.cena} accessible accessibilityLabel={cena.frase} accessibilityLiveRegion="polite">
      {cena.imagem ? (
        <Animated.View style={[s.moldura, { width: imgW, height: imgH, opacity: luz }]}>
          <Animated.Image source={cena.imagem} resizeMode="cover" style={[s.imagem, { transform: [{ scale: escala }] }]} />
          <View style={[StyleSheet.absoluteFill, s.sepia]} />
          <Image source={VINHETA} resizeMode="stretch" style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
      <Animated.View style={[s.texto, { opacity: luz, transform: [{ translateY: sobe }] }]}>
        <Text style={[s.frase, { color: cor }, isLoaded(FONTE_FRASE) && s.gotica]}>
          {cena.frase.slice(0, firme)}
          {rastro.map((c, i) => (
            <Text key={i} style={{ color: comAlfa(cor, (i + 1) / (RASTRO + 1)) }}>{c}</Text>
          ))}
          {/* Resto invisível: o bloco já nasce com o tamanho final e nada pula enquanto a frase é escrita. */}
          <Text style={s.oculto}>{cena.frase.slice(n)}</Text>
        </Text>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {gotas.map((g, i) => (
            <Animated.View
              key={i}
              style={[s.gota, { left: `${g.x}%`, top: `${g.y}%`, width: g.w, height: sangue.interpolate({ inputRange: [0, 1], outputRange: [0, g.h] }) }]}
            />
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

const imagemAleatoria = () => (IMAGENS.length ? IMAGENS[rng(IMAGENS.length)] : null);

/** Carregamento: uma cena atrás da outra enquanto os jogadores esperam (imagem + frase). */
export function FrasesCarregamento() {
  const [cena, setCena] = useState<Cena | null>(null);
  const seq = useRef(0);
  const proxima = () => {
    const frase = escolherFrase(temasCarregamento(), recentes, rng);
    lembrar(frase);
    setCena({ frase, imagem: imagemAleatoria(), id: ++seq.current });
  };
  useEffect(() => {
    let vivo = true;
    carregado.then(() => vivo && proxima());
    return () => {
      vivo = false;
    };
  }, []);
  return <View style={s.area}>{cena ? <CenaFrase cena={cena} onFim={proxima} /> : null}</View>;
}

/** Frase do resultado: escolhida uma vez, pelo resultado e pelos eventos que o servidor publicou; a imagem é o Monstro da partida. */
export function FraseResultado({ snapshot, treino }: { snapshot: Snapshot; treino: boolean }) {
  const [cena, setCena] = useState<Cena | null>(null);
  const result = snapshot.result;
  useEffect(() => {
    if (!result || cena) return;
    const eventos = snapshot.messages.flatMap((m) => (m.system && m.event ? [m.event.kind] : []));
    const tipo = result.monster.type as MonsterId | null;
    carregado.then(() => {
      const frase = escolherFrase(temasDoResultado(result, eventos, treino), recentes, rng);
      lembrar(frase);
      setCena({ frase, imagem: (tipo && MONSTROS[tipo]) || imagemAleatoria(), id: 1 });
    });
  }, [result, cena, snapshot.messages, treino]);
  if (!cena) return null;
  return (
    <View style={s.resultado}>
      <CenaFrase cena={cena} cor="#c9b9a0" />
      {treino ? null : <Muted>{ASSINATURA}</Muted>}
    </View>
  );
}

const s = StyleSheet.create({
  // Imagem ancorada no alto da área: frases de tamanhos diferentes crescem para baixo e não movem a imagem.
  area: { flexGrow: 1, minHeight: 300, justifyContent: "flex-start", paddingTop: 12, marginVertical: 6 },
  cena: { alignItems: "center", alignSelf: "stretch", paddingHorizontal: 8 },
  moldura: { alignSelf: "center", overflow: "hidden", borderRadius: 4, backgroundColor: "#000", marginBottom: 18 },
  imagem: { width: "100%", height: "100%" },
  sepia: { backgroundColor: "rgba(70,38,16,0.32)" },
  texto: { alignSelf: "stretch" },
  frase: {
    fontFamily: font.title, fontSize: 22, lineHeight: 31, textAlign: "center", letterSpacing: 0.5,
    textShadowColor: "#000", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 6,
  },
  gotica: { fontFamily: FONTE_FRASE, fontSize: 27, lineHeight: 34, letterSpacing: 0.6 }, // gótica é estreita: um pouco maior
  oculto: { color: "transparent", textShadowColor: "transparent" },
  gota: { position: "absolute", backgroundColor: "#6e1010", borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  resultado: { marginVertical: 14, gap: 8, alignItems: "center" },
});
