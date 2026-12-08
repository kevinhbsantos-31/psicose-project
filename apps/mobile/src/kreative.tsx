import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { color } from "./ui";

// Assinatura institucional Kreative Vision — logotipo e link são cópias exatas dos arquivos oficiais (não editar).
export const KREATIVE_INSTAGRAM = "https://www.instagram.com/kreative_vision?vrfl=MWtocmEzemphMDl2dg==";
const KREATIVE_LOGO = require("../assets/branding/kreative-logo.jpeg");
const TEXT = "Este aplicativo foi criado pela equipe Kreative Vision. Todos os direitos reservados.";

/** Rodapé discreto; ao toque, um halo verde→vermelho acende suavemente (instantâneo com "reduzir movimento"). */
export function KreativeSignature() {
  const glow = useRef(new Animated.Value(0)).current;
  const reduce = useRef(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduce.current = v)).catch(() => undefined);
  }, []);
  const to = (v: number) =>
    reduce.current ? glow.setValue(v) : Animated.timing(glow, { toValue: v, duration: 220, useNativeDriver: true }).start();

  return (
    <Pressable
      onPress={() => Linking.openURL(KREATIVE_INSTAGRAM).catch(() => undefined)}
      onPressIn={() => to(1)}
      onPressOut={() => to(0)}
      accessibilityRole="link"
      accessibilityLabel="Kreative Vision no Instagram"
      style={s.row}
    >
      <View style={s.logoBox}>
        <Animated.View style={[s.halo, { opacity: glow }]} />
        <Image source={KREATIVE_LOGO} style={s.logo} resizeMode="contain" />
      </View>
      <View style={s.textBox}>
        <Text style={s.text}>{TEXT}</Text>
        <Animated.View style={[s.underline, { opacity: glow }]}>
          <View style={[s.half, { backgroundColor: GREEN }]} />
          <View style={[s.half, { backgroundColor: RED }]} />
        </Animated.View>
      </View>
    </Pressable>
  );
}

const GREEN = "#2f9e5b";
const RED = color.accentHi;

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 8, opacity: 0.85 },
  logoBox: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  halo: {
    position: "absolute", width: 34, height: 34, borderRadius: 17, borderWidth: 2,
    borderTopColor: GREEN, borderLeftColor: GREEN, borderRightColor: RED, borderBottomColor: RED,
  },
  logo: { width: 28, height: 28, borderRadius: 14 },
  textBox: { flex: 1 },
  text: { color: color.muted, fontSize: 11 },
  underline: { flexDirection: "row", height: 1, marginTop: 2 },
  half: { flex: 1 },
});
