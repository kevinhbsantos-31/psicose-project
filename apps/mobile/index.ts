import { registerRootComponent } from "expo";
import { Component, createElement, type ComponentType, type ReactNode } from "react";
import { ScrollView, Text } from "react-native";

// Diagnóstico do beta: em vez de travar, o app mostra o erro na tela (o jogador manda um print no grupo).
let bootError: unknown = null;
let App: ComponentType | null = null;
try {
  require("./src/polyfills"); // antes do App (e do partysocket)
  App = require("./App").default;
} catch (e) {
  bootError = e;
}

let report: ((e: unknown) => void) | null = null;
const g = globalThis as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } };
const previous = g.ErrorUtils?.getGlobalHandler();
g.ErrorUtils?.setGlobalHandler((e, fatal) => (report ? report(e) : previous?.(e, fatal)));

class Root extends Component<object, { error: unknown }> {
  state = { error: bootError };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  componentDidMount() {
    report = (error) => this.setState({ error });
  }
  render(): ReactNode {
    const { error } = this.state;
    if (error || !App) {
      const text = error instanceof Error ? `${error.name}: ${error.message}\n\n${error.stack ?? ""}` : String(error);
      return createElement(ScrollView, { style: { flex: 1, backgroundColor: "#0d0a08", padding: 24, paddingTop: 48 } },
        createElement(Text, { style: { color: "#ebe0cb", fontSize: 18, fontWeight: "700" } }, "PSICOSE encontrou um erro"),
        createElement(Text, { style: { color: "#b6a78c", marginVertical: 8 } }, "Tire um print desta tela e mande no grupo."),
        createElement(Text, { selectable: true, style: { color: "#ebe0cb", fontFamily: "monospace", fontSize: 12 } }, text.slice(0, 3000)));
    }
    return createElement(App);
  }
}

registerRootComponent(Root);
