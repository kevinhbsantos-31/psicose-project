import { useState } from "react";
import { FlatList, Linking, StyleSheet, Text, View } from "react-native";
import { config } from "../config";
import { useWatch } from "../room";
import { Button, color, Muted, Title } from "../ui";
import { MONSTER_NAME } from "./RoomScreen";
import { devorados, FotoEvento } from "../eventos/FotoEvento";

const STATUS: Record<string, string> = { ativa: "em andamento", sucesso: "infectou", falha: "falhou", anulada: "anulada" };

/** D-72: espectador pago. Partida sorteada, tudo visível (Monstro, público, PVs, tentativas) com 3 min de atraso. */
export function SpectatorScreen({ onExit }: { onExit: () => void }) {
  const [round, setRound] = useState(0);
  const w = useWatch(round);
  const another = () => setRound((r) => r + 1);

  if (w.kind === "sorteando") return <Muted>Sorteando uma partida…</Muted>;
  if (w.kind === "sem_acesso") {
    return (
      <View>
        <Title>Modo espectador</Title>
        <Muted>Assista a partidas sorteadas, com chat público, PVs e o Monstro revelados (3 min de atraso). Passe de 30 dias na loja do site.</Muted>
        {config.siteUrl ? <Button title="Ver na loja" onPress={() => Linking.openURL(`${config.siteUrl}/loja`).catch(() => undefined)} /> : null}
        <Button title="Voltar" onPress={onExit} />
      </View>
    );
  }
  if (w.kind === "aviso" || !w.snapshot) {
    return (
      <View>
        <Title>Modo espectador</Title>
        <Muted>{w.kind === "aviso" ? w.text : "Conectando à partida…"}</Muted>
        {w.kind === "aviso" ? <Button title="Sortear outra partida" onPress={another} /> : null}
        <Button title="Voltar" onPress={onExit} />
      </View>
    );
  }

  const v = w.snapshot;
  const eaten = devorados(v.messages);
  const status = (p: (typeof v.players)[number]) => (p.abandoned ? " (saiu)" : eaten.has(p.codename) ? " (devorado)" : !p.alive ? " (morto)" : p.infected ? " 💀" : "");
  return (
    <View style={s.fill}>
      <Text style={s.banner}>👁 ESPECTADOR · atraso de {Math.round(v.delayMs / 60_000)} min · você não interfere</Text>
      <Text style={s.panel}>
        Monstro: {v.monster ? `${v.monster.codename}${v.monster.type ? ` (${MONSTER_NAME[v.monster.type]})` : " (escolhendo)"}` : "—"}
      </Text>
      <Muted>{v.players.map((p) => `${p.codename}${status(p)}`).join(" · ")}</Muted>
      {v.attempts.length ? (
        <View style={s.box}>
          {v.attempts.map((a) => (
            <Text key={a.id} style={s.small}>Tentativa em {a.target}: {STATUS[a.status]}{a.word ? ` · palavra "${a.word}"` : ""}</Text>
          ))}
        </View>
      ) : null}
      {v.result ? (
        <Text style={s.panel}>{v.result.winner === "inocentes" ? "Os Inocentes venceram." : "O Monstro venceu."}</Text>
      ) : null}
      <FlatList
        style={s.fill}
        data={v.messages}
        keyExtractor={(m) => String(m.seq)}
        renderItem={({ item }) => {
          const bait = v.attempts.some((a) => a.baitSeq === item.seq);
          return item.system ? (
            <>
              <Text style={s.system}>{item.text}</Text>
              {item.event ? <FotoEvento event={item.event} players={v.players} /> : null}
            </>
          ) : (
            <Text style={[s.msg, bait && s.bait]}>
              <Text style={s.from}>{item.to ? `[PV] ${item.from} → ${item.to}` : item.from}: </Text>
              {item.text}
              {bait ? <Text style={s.tag}>  isca</Text> : null}
            </Text>
          );
        }}
      />
      <Button title="Sortear outra partida" onPress={another} />
      <Button title="Sair" onPress={onExit} />
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  banner: { color: color.text, backgroundColor: color.accent, fontSize: 12, fontWeight: "700", textAlign: "center", padding: 6, borderRadius: 6 },
  panel: { color: color.text, fontSize: 15, fontWeight: "700", backgroundColor: color.panel, borderWidth: 1, borderColor: color.edge, borderRadius: 10, padding: 10, marginVertical: 6 },
  box: { backgroundColor: color.panel, borderRadius: 10, padding: 8, marginVertical: 4 },
  small: { color: color.muted, fontSize: 13, marginVertical: 1 },
  msg: { color: color.text, fontSize: 15, lineHeight: 21, marginVertical: 3 },
  bait: { backgroundColor: color.panel },
  system: { color: color.muted, fontSize: 14, fontStyle: "italic", marginVertical: 3 },
  from: { fontWeight: "700", color: color.muted },
  tag: { color: color.accentHi, fontWeight: "700", fontSize: 12 },
});
