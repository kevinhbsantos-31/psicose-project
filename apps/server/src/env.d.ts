declare namespace Cloudflare {
  interface Env {
    Room: DurableObjectNamespace<import("./room").Room>;
    Matchmaker: DurableObjectNamespace<import("./matchmaker").Matchmaker>;
    Presence: DurableObjectNamespace<import("./presence").Presence>;
    ENVIRONMENT: string;
    /** Limites de requisições (D-74). Opcionais para o código não quebrar se o binding faltar. */
    LIMITE_IP?: RateLimit;
    LIMITE_USUARIO?: RateLimit;
    /** Workers AI (só staging/produção; nos testes e no dev local fica ausente → fallback local). */
    AI?: Ai;
    /** URL do projeto Supabase do PSICOSE (nunca de outro projeto, D-22). */
    SUPABASE_URL: string;
    /** Opcional: JWKS estático (JSON). Usado nos testes; em produção as chaves vêm do Supabase. */
    AUTH_JWKS?: string;
    /** Secreta (wrangler secret): grava os registros de arbitragem no Supabase. Sem ela, ficam na fila da sala. */
    SUPABASE_SECRET_KEY?: string;
    /** Só nos testes. */
    TEST_PRIVATE_JWK?: string;
  }
}
interface Env extends Cloudflare.Env {}
