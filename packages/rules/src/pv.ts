// PV não lido (lado do cliente): quem me escreveu no privado depois da última vez que abri a conversa com essa pessoa.
import type { ChatMessage } from "./room";

/** Codinomes com PV novo para `me`. `vistos[codinome]` = maior seq já vista naquela conversa; `aberto` = conversa na tela. */
export function pvsNaoLidos(messages: ChatMessage[], me: string, vistos: Record<string, number>, base: number, aberto: string | null): Set<string> {
  const out = new Set<string>();
  for (const m of messages) {
    if (m.system || m.to !== me || !m.from || m.from === me || m.from === aberto) continue;
    if (m.seq > (vistos[m.from] ?? base)) out.add(m.from);
  }
  return out;
}
