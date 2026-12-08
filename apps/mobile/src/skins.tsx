// Minhas Skins no app (PROGRESSAO.md §1, §2 e §7; D-61). O app só LÊ o inventário e equipa o que já possui:
// compras acontecem só no site, e o servidor do site grava no inventário. "Obter skins" abre a loja no navegador.
import { useCallback, useEffect, useState } from "react";
import { AppState, Image, Linking, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { config } from "./config";
import { supabase } from "./supabase";
import { Button, color, font, Muted } from "./ui";

/** Aparências-base gratuitas: mesmas 8 do site (apps/web/public/js/portal.js, LOOKS). */
export const LOOKS: Record<string, { label: string; full: ImageSourcePropType; mini: ImageSourcePropType }> = {
  m1: { label: "Masculino 1", full: require("../assets/civis/m1.webp"), mini: require("../assets/civis/m1-mini.webp") },
  m2: { label: "Masculino 2", full: require("../assets/civis/m2.webp"), mini: require("../assets/civis/m2-mini.webp") },
  m3: { label: "Masculino 3", full: require("../assets/civis/m3.webp"), mini: require("../assets/civis/m3-mini.webp") },
  m4: { label: "Masculino 4", full: require("../assets/civis/m4.webp"), mini: require("../assets/civis/m4-mini.webp") },
  f1: { label: "Feminino 1", full: require("../assets/civis/f1.webp"), mini: require("../assets/civis/f1-mini.webp") },
  f2: { label: "Feminino 2", full: require("../assets/civis/f2.webp"), mini: require("../assets/civis/f2-mini.webp") },
  f3: { label: "Feminino 3", full: require("../assets/civis/f3.webp"), mini: require("../assets/civis/f3-mini.webp") },
  f4: { label: "Feminino 4", full: require("../assets/civis/f4.webp"), mini: require("../assets/civis/f4-mini.webp") },
};

type Visual = { look: string | null; skins: string[]; equipped: string | null; state: "carregando" | "ok" | "inativo" | "erro" };
const EMPTY: Visual = { look: null, skins: [], equipped: null, state: "carregando" };

/** Lê aparência, skin equipada e skins do inventário. Relê ao voltar de segundo plano (a compra acabou de ser feita no site). */
export function useVisual(enabled: boolean) {
  const [v, setV] = useState<Visual>(EMPTY);
  const load = useCallback(async () => {
    if (!enabled) return setV({ ...EMPTY, state: "inativo" });
    const [perfil, inv] = await Promise.all([
      supabase.from("perfil_visual").select("aparencia, skin_equipada").maybeSingle(),
      supabase.from("inventario").select("item_id").eq("tipo", "skin").order("obtido_em"),
    ]);
    const err = perfil.error ?? inv.error;
    // Tabelas ainda não criadas (migração 20261118000000_inventario preparada, não aplicada): o app segue sem skins.
    if (err) return setV({ ...EMPTY, state: err.code === "PGRST205" || err.code === "42P01" ? "inativo" : "erro" });
    const look = perfil.data?.aparencia;
    setV({ look: look && look in LOOKS ? look : null, skins: (inv.data ?? []).map((r) => r.item_id), equipped: perfil.data?.skin_equipada ?? null, state: "ok" });
  }, [enabled]);

  useEffect(() => {
    load().catch(() => setV({ ...EMPTY, state: "erro" }));
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") load().catch(() => undefined); });
    return () => sub.remove();
  }, [load]);

  /** null = voltar à aparência-base. O banco recusa uma skin que não está no inventário (RLS). */
  const equip = async (skin: string | null) => {
    const uid = (await supabase.auth.getSession()).data.session?.user.id;
    if (!uid) return false;
    // .select(): sem linha de perfil (aparência nunca escolhida) o UPDATE afeta 0 linhas e não dá erro; isso não é sucesso.
    const { data, error } = await supabase.from("perfil_visual").update({ skin_equipada: skin }).eq("user_id", uid).select("user_id");
    const ok = !error && !!data?.length;
    if (ok) setV((cur) => ({ ...cur, equipped: skin }));
    return ok;
  };
  return { ...v, reload: load, equip };
}

/** Imagem da skin da loja: servida pelo site (o app não embute skins pagas). */
const skinImage = (id: string) => ({ uri: `${config.siteUrl}/img/skins/${encodeURIComponent(id)}-mini.webp` });

export function MySkins({ visual }: { visual: ReturnType<typeof useVisual> }) {
  const [msg, setMsg] = useState<string | null>(null);
  const openShop = () => Linking.openURL(`${config.siteUrl}/loja`).catch(() => setMsg("Não foi possível abrir o navegador."));
  const equip = async (id: string | null) => setMsg((await visual.equip(id)) ? null : "Não foi possível equipar. Tente de novo.");
  const base = visual.look ? LOOKS[visual.look] : null;

  return (
    <>
      {visual.state === "carregando" ? <Muted>Carregando suas skins…</Muted> : null}
      {visual.state === "inativo" ? <Muted>Suas skins aparecem aqui quando a conta do site estiver ligada ao app.</Muted> : null}
      {visual.state === "erro" ? <Muted>Não foi possível carregar suas skins. Verifique a conexão.</Muted> : null}
      <View style={s.grid}>
        {base ? <Card img={base.mini} label={`${base.label} (básica)`} on={visual.equipped === null} onPress={() => equip(null)} /> : null}
        {visual.skins.map((id) => (
          <Card key={id} img={config.siteUrl ? skinImage(id) : null} label={id} on={visual.equipped === id} onPress={() => equip(id)} />
        ))}
      </View>
      {msg ? <Text style={s.err}>{msg}</Text> : null}
      <Muted>Skins são só visuais: não mudam nada na partida. Compras são feitas só no site e chegam aqui na sua conta.</Muted>
      {config.siteUrl ? <Button title="Obter skins" onPress={openShop} /> : <Muted>A loja do site ainda não tem endereço público.</Muted>}
    </>
  );
}

function Card({ img, label, on, onPress }: { img: ImageSourcePropType | null; label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.card, on && s.cardOn]} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label}${on ? ", equipada" : ""}`}>
      {img ? <Image source={img} style={s.img} resizeMode="contain" /> : <View style={s.img} />}
      <Text style={s.label} numberOfLines={2}>{label}</Text>
      <Text style={s.tag}>{on ? "Equipada" : "Usar"}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginVertical: 8 },
  card: { width: 96, alignItems: "center", padding: 8, borderWidth: 1, borderColor: color.edge, backgroundColor: color.panel, borderRadius: 6 },
  cardOn: { borderColor: color.accentHi },
  img: { width: 60, height: 120 },
  label: { color: color.text, fontFamily: font.title, fontSize: 12, textAlign: "center", marginTop: 4 },
  tag: { color: color.muted, fontSize: 11, marginTop: 2 },
  err: { color: color.accentHi, marginVertical: 4 },
});
