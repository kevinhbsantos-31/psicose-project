// Cenário de fundo (terror psicológico): parede velha no escuro, um foco de luz que vaga devagar e às vezes falha,
// e vinheta. Inspirado no vídeo de referência do proprietário (parede descascada iluminada por lanterna).
// Só transform/opacity com driver nativo: custo de GPU baixo, nada roda no JS por quadro.
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, useWindowDimensions, View } from "react-native";

const PAREDE = require("../assets/atmosfera/parede.webp");
const LUZ = require("../assets/atmosfera/luz.png");
const VINHETA = require("../assets/atmosfera/vinheta.png");

/** Movimento reduzido do sistema (acessibilidade): sem animações contínuas. */
export function useMovimentoReduzido() {
  const [reduzir, setReduzir] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduzir).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduzir);
    return () => sub.remove();
  }, []);
  return reduzir;
}

export function Atmosfera() {
  const { width, height } = useWindowDimensions();
  const reduzir = useMovimentoReduzido();
  const vaga = useRef(new Animated.Value(0)).current; // 0..1: percurso da luz
  const falha = useRef(new Animated.Value(1)).current; // tremulação da luz

  useEffect(() => {
    if (reduzir) return;
    const percurso = Animated.loop(
      Animated.sequence([
        Animated.timing(vaga, { toValue: 1, duration: 17000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(vaga, { toValue: 0, duration: 17000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    // Falha da lâmpada: longos períodos estáveis e, de vez em quando, duas piscadas rápidas.
    const piscar = Animated.loop(
      Animated.sequence([
        Animated.delay(6500),
        Animated.timing(falha, { toValue: 0.35, duration: 70, useNativeDriver: true }),
        Animated.timing(falha, { toValue: 1, duration: 90, useNativeDriver: true }),
        Animated.timing(falha, { toValue: 0.55, duration: 60, useNativeDriver: true }),
        Animated.timing(falha, { toValue: 1, duration: 240, useNativeDriver: true }),
        Animated.delay(9000),
      ]),
    );
    percurso.start();
    piscar.start();
    return () => {
      percurso.stop();
      piscar.stop();
    };
  }, [reduzir, vaga, falha]);

  const lado = Math.max(width, height) * 1.1;
  const translateX = vaga.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-width * 0.35, width * 0.1, width * 0.3] });
  const translateY = vaga.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-height * 0.18, height * 0.06, -height * 0.05] });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Image source={PAREDE} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <View style={[StyleSheet.absoluteFill, s.escuro]} />
      <Animated.Image
        source={LUZ}
        style={[
          s.luz,
          { width: lado, height: lado, left: (width - lado) / 2, top: (height - lado) / 2, opacity: Animated.multiply(falha, 0.3) },
          { transform: [{ translateX }, { translateY }] },
        ]}
      />
      <Image source={VINHETA} style={StyleSheet.absoluteFill} resizeMode="stretch" />
    </View>
  );
}

const s = StyleSheet.create({
  escuro: { backgroundColor: "rgba(9,6,4,0.62)" }, // mantém a leitura do chat e dos botões
  luz: { position: "absolute" },
});
