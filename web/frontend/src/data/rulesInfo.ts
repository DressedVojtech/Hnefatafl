import type { RuleVariant } from "../types/game";

export interface RuleInfo {
  title: string;
  bullets: string[];
}

export const RULES_INFO: Record<Exclude<RuleVariant, "custom">, RuleInfo> = {
  copenhagen: {
    title: "Copenhagen Hnefatafl (11×11)",
    bullets: [
      "Attackers (24 black) move first; Defenders (12 white + King) guard the center.",
      "Defenders win when the King escapes to any of the four corner squares.",
      "Attackers win by surrounding the King on all four orthogonal sides.",
      "Regular pieces are captured by sandwiching them between two hostile pieces, a corner, or the empty throne.",
      "The King may assist in capturing attackers.",
      "Only the King may stop on the throne or corner squares (pieces may pass over an empty throne).",
    ],
  },
  fetlar: {
    title: "Fetlar / Hnefatafl (11×11)",
    bullets: [
      "Classic tournament ruleset with armed King and corner escape.",
      "Defenders win when the King reaches any corner square.",
      "Attackers win by capturing the King on all four sides (or three sides plus the throne).",
      "Shieldwall captures on the board edge apply in standard play.",
    ],
  },
  brandubh: {
    title: "Brandubh (7×7)",
    bullets: [
      "Compact Irish variant on a 7×7 board.",
      "Defenders win by escaping to any corner square.",
      "Attackers surround and capture the King to win.",
    ],
  },
  ardri: {
    title: "Ard Ri (7×7)",
    bullets: [
      "Traditional 7×7 variant closely related to Brandubh.",
      "Defenders win when the King reaches a corner square.",
      "Attackers win by capturing the King orthogonally.",
    ],
  },
  tablut: {
    title: "Tablut (9×9)",
    bullets: [
      "Sámi/Swedish variant played on a 9×9 board.",
      "Defenders win by reaching any edge or corner square according to variant rules.",
      "Attackers capture the King by surrounding him on all four sides.",
    ],
  },
  ashton_tablut: {
    title: "Ashton Tablut (9×9)",
    bullets: [
      "Reconstructed 9×9 Tablut ruleset from Carl Linnaeus's notes.",
      "Defenders win when the King reaches any edge square.",
      "Attackers capture the King on four sides (or three sides against the throne).",
    ],
  },
  tawlbwrdd: {
    title: "Tawlbwrdd (11×11)",
    bullets: [
      "Welsh variant on an 11×11 board.",
      "Defenders aim to escape to the corners while Attackers seek to capture the King.",
      "Standard custodial captures apply between hostile pieces and special squares.",
    ],
  },
  edge_escape: {
    title: "Edge Escape",
    bullets: [
      "Defenders win when the King reaches any outer edge square, not only the four corners.",
      "Attackers win by capturing the King.",
      "Standard custodial captures apply.",
    ],
  },
};