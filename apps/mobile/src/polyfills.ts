// O partysocket, no React Native, recria cada evento do WebSocket com `new MessageEvent(...)`, que o Hermes
// (Android) não tem: a primeira mensagem do servidor derrubava o app. Carregado antes de qualquer conexão.
const g = globalThis as { MessageEvent?: unknown; Event: typeof Event };
if (typeof g.MessageEvent === "undefined") {
  g.MessageEvent = class MessageEvent extends g.Event {
    data: unknown;
    origin: string;
    lastEventId: string;
    constructor(type: string, init: { data?: unknown; origin?: string; lastEventId?: string } = {}) {
      super(type);
      this.data = init.data;
      this.origin = init.origin ?? "";
      this.lastEventId = init.lastEventId ?? "";
    }
  };
}
export {};
