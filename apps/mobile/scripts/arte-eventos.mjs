// Gera src/eventos/arte.ts com os require() da arte de evento que existe em assets/eventos (D-75).
// O Metro só empacota require() estático; por isso a lista é gerada. Rodar depois de trocar a arte: node scripts/arte-eventos.mjs
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = new URL("../assets/eventos/", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const EVENTOS = ["infectado", "baleado", "devorado", "monstro_morto", "vitoria_monstro"];
const req = (p) => `require("../../assets/eventos/${p}")`;
const webp = (dir) => (existsSync(join(RAIZ, dir)) ? readdirSync(join(RAIZ, dir)).filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5)) : []);

const fundos = EVENTOS.filter((e) => webp(e).includes("fundo")).map((e) => `  ${e}: ${req(`${e}/fundo.webp`)},`);
const camadas = EVENTOS.flatMap((e) => webp(e).filter((c) => c !== "fundo").map((c) => `  "${e}/${c}": ${req(`${e}/${c}.webp`)},`));
if (existsSync(join(RAIZ, "antiga.webp"))) camadas.push(`  antiga: ${req("antiga.webp")},`);
const poses = ["poses", "skins"].flatMap((base) =>
  webp(base).length === 0 && existsSync(join(RAIZ, base))
    ? readdirSync(join(RAIZ, base)).map((k) => `  "${k}": { ${webp(`${base}/${k}`).map((p) => `${p}: ${req(`${base}/${k}/${p}.webp`)}`).join(", ")} },`)
    : [],
);
const monstros = webp("monstros").map((m) => `  ${m}: ${req(`monstros/${m}.webp`)},`);

writeFileSync(new URL("../src/eventos/arte.ts", import.meta.url), `// GERADO por scripts/arte-eventos.mjs — não editar à mão.
import type { EventKind, MonsterId } from "@psicose/rules";
import type { ImageSourcePropType } from "react-native";
import type { Pose } from "./cenas";

export const FUNDOS: Partial<Record<EventKind, ImageSourcePropType>> = {
${fundos.join("\n")}
};
export const CAMADAS: Partial<Record<string, ImageSourcePropType>> = {
${camadas.join("\n")}
};
export const POSES: Partial<Record<string, Partial<Record<Pose, ImageSourcePropType>>>> = {
${poses.join("\n")}
};
export const MONSTROS: Partial<Record<MonsterId, ImageSourcePropType>> = {
${monstros.join("\n")}
};
`);
console.log(`arte.ts: ${fundos.length} fundos, ${camadas.length} camadas, ${poses.length} conjuntos de poses, ${monstros.length} monstros`);
