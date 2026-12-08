// GERADO por scripts/arte-eventos.mjs — não editar à mão.
import type { EventKind, MonsterId } from "@psicose/rules";
import type { ImageSourcePropType } from "react-native";
import type { Pose } from "./cenas";

export const FUNDOS: Partial<Record<EventKind, ImageSourcePropType>> = {

};
export const CAMADAS: Partial<Record<string, ImageSourcePropType>> = {

};
export const POSES: Partial<Record<string, Partial<Record<Pose, ImageSourcePropType>>>> = {

};
export const MONSTROS: Partial<Record<MonsterId, ImageSourcePropType>> = {
  anfitriao: require("../../assets/eventos/monstros/anfitriao.webp"),
  concordante: require("../../assets/eventos/monstros/concordante.webp"),
  confidente: require("../../assets/eventos/monstros/confidente.webp"),
  contestador: require("../../assets/eventos/monstros/contestador.webp"),
  delator: require("../../assets/eventos/monstros/delator.webp"),
  eco: require("../../assets/eventos/monstros/eco.webp"),
  observador: require("../../assets/eventos/monstros/observador.webp"),
  reflexo: require("../../assets/eventos/monstros/reflexo.webp"),
  silencioso: require("../../assets/eventos/monstros/silencioso.webp"),
  socorro: require("../../assets/eventos/monstros/socorro.webp"),
};
