import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { FrasesCarregamento } from "../frases";
import { useQueue } from "../room";
import { Button, color, Muted, Title } from "../ui";

/** Procurando partida. O jogador só está na fila enquanto esta tela está aberta. */
export function QueueScreen({ onMatched, onCancel }: { onMatched: (code: string) => void; onCancel: () => void }) {
  const q = useQueue();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (q.kind === "encontrada") onMatched(q.code);
  }, [q, onMatched]);

  if (q.kind === "encerrada") {
    return (
      <View>
        <Title>Busca encerrada</Title>
        <Muted>{q.reason}</Muted>
        <Button title="Voltar" onPress={onCancel} />
      </View>
    );
  }
  const secs = q.kind === "buscando" && q.since ? Math.max(0, Math.floor((now - q.since) / 1000)) : 0;
  return (
    <View style={{ flex: 1 }}>
      <Title>{q.kind === "encontrada" ? "Partida encontrada" : "Procurando jogadores…"}</Title>
      <ActivityIndicator color={color.accentHi} size="small" />
      <FrasesCarregamento />
      {q.kind === "buscando" ? (
        <>
          <Muted>{q.waiting > 0 ? `${q.waiting} de 4 jogadores na fila.` : "Entrando na fila…"}</Muted>
          <Muted>Esperando há {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}. Mantenha esta tela aberta.</Muted>
          <Button title="Cancelar busca" onPress={onCancel} />
        </>
      ) : (
        <Muted>Preparando a partida…</Muted>
      )}
    </View>
  );
}
