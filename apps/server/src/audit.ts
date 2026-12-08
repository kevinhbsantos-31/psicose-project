/**
 * Envio dos registros de arbitragem ao Supabase de staging (decisão do proprietário, 16/11/2026).
 * Os registros saem de uma fila no armazenamento da sala; se o envio falhar, ficam lá e são reenviados.
 * Gravação idempotente (`ignore-duplicates`): reenviar nunca duplica nem altera um registro.
 */
export type AuditTable = "match_decisions" | "arbitration_requests";

const CONFLICT: Record<AuditTable, string> = {
  match_decisions: "match_id,event_key",
  arbitration_requests: "id",
};

export interface OutboxItem {
  table: AuditTable;
  row: object;
}

/** Sem a chave secreta configurada, nada é enviado e os registros esperam na fila. */
export const auditEnabled = (env: Env) => Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY);

export async function insertRows(env: Env, table: AuditTable, rows: object[]): Promise<void> {
  const key = env.SUPABASE_SECRET_KEY!;
  const headers: Record<string, string> = {
    apikey: key,
    "content-type": "application/json",
    prefer: "resolution=ignore-duplicates,return=minimal",
  };
  // Chave antiga (JWT service_role) também vai no Authorization; a nova (sb_secret_) só no apikey.
  if (key.startsWith("eyJ")) headers.authorization = `Bearer ${key}`;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${table}?on_conflict=${CONFLICT[table]}`, {
    method: "POST",
    headers,
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`supabase ${table} ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
