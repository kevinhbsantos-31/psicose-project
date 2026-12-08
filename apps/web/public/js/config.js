// Configuração pública do site (nada aqui é segredo: a chave publicável do Supabase também vai no app).
// shortcut: só staging; ao criar a produção (PT-10), escolher pelo domínio (location.hostname).
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
export const CONFIG = {
  ambiente: local ? "local" : "staging",
  supabaseUrl: "https://ymzdoczfythrqthlzkag.supabase.co",
  supabaseKey: "sb_publishable_utXUnzdGNT3lQy0HjJJD2A_-JuHWalj",
  gameServer: "https://psicose-server-staging.kevin-hb-santos.workers.dev",
};
