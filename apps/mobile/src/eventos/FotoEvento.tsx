// D-75: fotografia de um acontecimento da partida, montada por camadas: fundo → personagens nas vagas → camadas fixas → foto antiga.
import type { GameEvent } from "@psicose/rules";
import { useState } from "react";
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { LOOKS } from "../skins";
import { color, font } from "../ui";
import { CAMADAS, CENAS, FUNDOS, MONSTROS, POSES, type Papel, type Pose, type Vaga } from "./cenas";

const SILHUETA = require("../../assets/painel/silhueta.png");
const PROPORCAO = 0.75; // foto 4:3

/** Basta codinome + arte: serve ao snapshot do jogador e ao do espectador. */
export type Jogador = { codename: string; look: string | null; skin: string | null };

/** Codinome de cada vaga, a partir do evento. */
export function quemNaVaga(e: GameEvent, papel: Papel, indice = 0): string | undefined {
  return papel === "alvo" ? e.alvo : papel === "atirador" ? e.atirador : e.outros?.[indice];
}

/** Arte da pose: skin → aparência → provisório (aparência de pé) → silhueta. */
export function artePose(p: Jogador | undefined, pose: Pose): { src: ImageSourcePropType; provisoria: boolean } {
  const real = (p?.skin && POSES[p.skin]?.[pose]) || (p?.look && POSES[p.look]?.[pose]);
  if (real) return { src: real, provisoria: false };
  return { src: (p?.look && LOOKS[p.look]?.full) || SILHUETA, provisoria: pose !== "de_pe" };
}

export function FotoEvento({ event, players }: { event: GameEvent; players: readonly Jogador[] }) {
  const [w, setW] = useState(0);
  const h = w * PROPORCAO;
  const cena = CENAS[event.kind];
  const fundo = FUNDOS[event.kind];
  const monstro = cena.monstroAoFundo && event.tipo ? MONSTROS[event.tipo] : undefined;
  const vagas = cena.vagas.filter((v) => quemNaVaga(event, v.papel, v.indice));
  const pct = (n: number, total: number) => (n / 100) * total;

  return (
    <View style={s.moldura} onLayout={(e) => setW(e.nativeEvent.layout.width - 12)} accessibilityRole="image" accessibilityLabel={`Fotografia: ${event.kind.replace("_", " ")}`}>
      <View style={[s.foto, { height: h }]}>
        {fundo ? <Image source={fundo} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        {monstro ? <Image source={monstro} style={[StyleSheet.absoluteFill, { opacity: 0.55 }]} resizeMode="cover" /> : null}
        {w > 0 &&
          [...vagas.map((v) => ({ z: v.z, el: <Personagem key={`v${v.papel}${v.indice ?? 0}`} vaga={v} p={players.find((p) => p.codename === quemNaVaga(event, v.papel, v.indice))} W={w} H={h} /> })),
           ...cena.camadas.flatMap((c) => {
             const src = CAMADAS[`${event.kind}/${c.id}`];
             return src ? [{ z: c.z, el: <Image key={c.id} source={src} resizeMode="contain" style={{ position: "absolute", left: pct(c.x - c.w / 2, w), top: pct(c.y, h), width: pct(c.w, w), height: pct(c.h, h) }} /> }] : [];
           })]
            .sort((a, b) => a.z - b.z)
            .map((x) => x.el)}
        {/* Foto antiga provisória: tom sépia e vinheta. A textura de papel manchado entra como camada "antiga". */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.sepia]} />
        {CAMADAS.antiga ? <Image source={CAMADAS.antiga} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        {!fundo && !monstro && event.tipo ? <Text style={s.legenda}>{event.tipo}</Text> : null}
      </View>
    </View>
  );
}

function Personagem({ vaga, p, W, H }: { vaga: Vaga; p: Jogador | undefined; W: number; H: number }) {
  const { src, provisoria } = artePose(p, vaga.pose);
  const caido = vaga.pose === "caido";
  // Recorte em pé tem proporção ~1:2.4. Caído: o comprimento vai na horizontal.
  const comp = (vaga.h / 100) * H * (caido ? W / H : 1);
  const larg = comp / 2.4;
  const box = caido && !provisoria ? { width: comp, height: larg } : { width: larg, height: comp };
  const left = (vaga.x / 100) * W - (caido ? comp : larg) / 2;
  const bottom = H - (vaga.y / 100) * H;
  const transform = [
    ...(caido && provisoria ? [{ translateX: (comp - larg) / 2 }, { translateY: (comp - larg) / 2 }, { rotate: "-90deg" }] : []),
    ...(vaga.espelhar ? [{ scaleX: -1 }] : []),
    ...(vaga.pose === "ferido" && provisoria ? [{ rotate: "4deg" }] : []),
  ];
  return (
    <View style={{ position: "absolute", left, bottom, width: caido ? comp : larg, height: caido ? larg : comp }}>
      <Image source={src} resizeMode="contain" style={[box, { transform }]} />
      {/* Sombra de contato no chão: assenta o personagem na cena. */}
      <View style={[s.sombra, { width: (caido ? comp : larg) * 0.9 }]} />
    </View>
  );
}

const s = StyleSheet.create({
  moldura: { backgroundColor: "#e8dcc4", padding: 6, marginVertical: 6, transform: [{ rotate: "-0.6deg" }] },
  foto: { backgroundColor: "#1a1410", overflow: "hidden" },
  sepia: { backgroundColor: "rgba(112, 72, 30, 0.28)", borderWidth: 10, borderColor: "rgba(0, 0, 0, 0.35)" },
  sombra: { position: "absolute", bottom: -3, alignSelf: "center", height: 8, borderRadius: 50, backgroundColor: "rgba(0,0,0,0.55)", zIndex: -1 },
  legenda: { position: "absolute", top: 8, alignSelf: "center", color: color.text, fontFamily: font.title, opacity: 0.6 },
});

/** Codinomes devorados (D-75): quem morreu pela infecção aparece como "devorado", não "morto". */
export const devorados = (messages: readonly { event?: GameEvent }[]) =>
  new Set(messages.flatMap((m) => (m.event?.kind === "devorado" ? [m.event.alvo] : [])));
