// D-75: fichas de composição das fotografias de evento. Uma cena por evento; os personagens entram nas vagas.
// Para incluir arte nova basta preencher FUNDOS, CAMADAS e POSES: as fichas e o componente não mudam.
import type { EventKind, MonsterId } from "@psicose/rules";
import type { ImageSourcePropType } from "react-native";

export type Pose = "de_pe" | "ferido" | "mirando" | "caido";
export type Papel = "alvo" | "atirador" | "outros";

/** Vaga de um personagem. Medidas em % da foto: x = centro, y = linha dos pés, h = altura (caído: comprimento). */
export interface Vaga {
  papel: Papel;
  /** Para "outros": qual da lista (0, 1, 2…). */
  indice?: number;
  pose: Pose;
  x: number;
  y: number;
  h: number;
  espelhar?: boolean;
  /** Ordem das camadas: maior = mais à frente. */
  z: number;
}

/** Camada fixa da cena (sombra, criatura, sangue, fumaça, arma). */
export interface Camada { id: string; z: number; x: number; y: number; w: number; h: number }

export interface Cena {
  vagas: Vaga[];
  camadas: Camada[];
  /** Arte do Monstro atrás da cena (vitória do Monstro). */
  monstroAoFundo?: boolean;
}

export const CENAS: Record<EventKind, Cena> = {
  infectado: {
    vagas: [{ papel: "alvo", pose: "ferido", x: 50, y: 96, h: 86, z: 2 }],
    camadas: [],
  },
  baleado: {
    vagas: [
      { papel: "atirador", pose: "mirando", x: 26, y: 94, h: 84, z: 3 },
      { papel: "alvo", pose: "caido", x: 68, y: 92, h: 52, z: 2 },
    ],
    camadas: [{ id: "sombra", z: 1, x: 82, y: 10, w: 22, h: 60 }],
  },
  devorado: {
    vagas: [{ papel: "alvo", pose: "caido", x: 50, y: 92, h: 60, z: 2 }],
    camadas: [{ id: "criatura", z: 3, x: 50, y: 18, w: 60, h: 70 }],
  },
  monstro_morto: {
    vagas: [
      { papel: "outros", indice: 0, pose: "de_pe", x: 48, y: 78, h: 62, z: 1 },
      { papel: "outros", indice: 1, pose: "de_pe", x: 64, y: 78, h: 62, z: 1 },
      { papel: "outros", indice: 2, pose: "de_pe", x: 80, y: 78, h: 62, z: 1 },
      { papel: "atirador", pose: "mirando", x: 18, y: 96, h: 86, z: 3 },
      { papel: "alvo", pose: "caido", x: 60, y: 96, h: 50, z: 2 },
    ],
    camadas: [{ id: "fumaca", z: 4, x: 30, y: 22, w: 14, h: 22 }],
  },
  vitoria_monstro: {
    vagas: [
      { papel: "alvo", pose: "de_pe", x: 50, y: 82, h: 72, z: 2 },
      { papel: "outros", indice: 0, pose: "caido", x: 22, y: 97, h: 40, z: 3 },
      { papel: "outros", indice: 1, pose: "caido", x: 78, y: 97, h: 40, z: 3, espelhar: true },
      { papel: "outros", indice: 2, pose: "caido", x: 50, y: 99, h: 40, z: 4 },
    ],
    camadas: [],
    monstroAoFundo: true,
  },
};

// Arte (Etapa 3): gerada por scripts/arte-eventos.mjs a partir de assets/eventos/.
// Item ausente = provisório: fundo escuro e a aparência de pé no lugar da pose.
export { CAMADAS, FUNDOS, MONSTROS, POSES } from "./arte";
