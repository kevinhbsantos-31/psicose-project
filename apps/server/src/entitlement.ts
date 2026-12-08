import { parseVisual, type Visual } from "@psicose/rules";
import { auditEnabled } from "./audit";

/** Cabeçalho interno Worker → sala: conexão de espectador já autorizada. Valor do cliente é sempre descartado. */
export const SPECTATOR_HEADER = "x-psicose-espectador";

/**
 * D-72: modo espectador = item "espectador" no inventário, vendido como passe de 30 dias (expira_em) e
 * concedido sem prazo aos afiliados (origem "afiliado", expira_em null). Na dúvida (erro ou sem banco), nega.
 */
export async function canSpectate(env: Env, userId: string): Promise<boolean> {
  // Ambiente local/testes não tem Supabase: libera para poder testar. Staging/produção sempre consultam o banco.
  if (!auditEnabled(env)) return env.ENVIRONMENT === "development";
  const key = env.SUPABASE_SECRET_KEY!;
  const headers: Record<string, string> = { apikey: key };
  if (key.startsWith("eyJ")) headers.authorization = `Bearer ${key}`;
  const q = `user_id=eq.${encodeURIComponent(userId)}&tipo=eq.item&item_id=eq.espectador&select=expira_em`;
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/inventario?${q}`, { headers });
    if (!res.ok) return false;
    const rows = await res.json<{ expira_em: string | null }[]>();
    return rows.some((r) => r.expira_em === null || Date.parse(r.expira_em) > Date.now());
  } catch {
    return false;
  }
}

/**
 * D-75: aparência e skin equipada do inventário (perfil_visual). O app nunca informa isso.
 * A política "equipa o que possui" já impede equipar skin fora do inventário; aqui só lemos com a chave do servidor.
 * Sem banco (local/testes), erro ou sem perfil → null: o personagem aparece como silhueta, nunca com aparência inventada.
 */
export async function fetchVisual(env: Env, userId: string): Promise<Visual | null> {
  if (!auditEnabled(env)) return null;
  const key = env.SUPABASE_SECRET_KEY!;
  const headers: Record<string, string> = { apikey: key };
  if (key.startsWith("eyJ")) headers.authorization = `Bearer ${key}`;
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/perfil_visual?user_id=eq.${encodeURIComponent(userId)}&select=aparencia,skin_equipada`, { headers });
    if (!res.ok) return null;
    return parseVisual((await res.json<unknown[]>())[0] ?? null);
  } catch {
    return null;
  }
}
