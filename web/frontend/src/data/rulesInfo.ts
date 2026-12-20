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
      "Only the King may stop on the throne or corner squares (pieces may pass over an empty throne)."
    ]
  },
  fetlar: {
    title: "Fetlar Hnefatafl (11×11)",
    bullets: [
      "Attackers (24 black) move first; Defenders (12 white + King) start in the center.",
      "Defenders win when the King reaches any of the four corner squares.",
      "Attackers win by surrounding the King on all four sides.",
      "The King is unarmed and cannot assist in capturing attackers.",
      "Empty throne and corners are hostile and help capture regular pieces."
    ]
  },
  edge_escape: {
    title: "Edge Escape Hnefatafl (11×11)",
    bullets: [
      "Attackers (24 black) move first; Defenders (12 white + King) defend the center.",
      "Defenders win as soon as the King reaches ANY edge square of the board.",
      "Attackers win by surrounding the King on all four sides.",
      "The King may assist in capturing attackers.",
      "Empty throne and corners are hostile for captures."
    ]
  },
  tawlbwrdd: {
    title: "Tawlbwrdd (11×11)",
    bullets: [
      "Traditional Welsh variant: 24 Attackers (black) vs 12 Defenders (white) + King.",
      "Attackers form triangular camps on the sides.",
      "Defenders win when the King reaches ANY edge square of the board.",
      "Attackers win by surrounding the King on all four orthogonal sides.",
      "The King may assist in capturing attackers; empty throne and corners are hostile."
    ]
  },
  tablut: {
    title: "Tablut (9×9)",
    bullets: [
      "Classic Sámi variant: 16 Attackers (black) vs 8 Defenders (white) + King.",
      "Defenders win when the King reaches ANY edge square of the board.",
      "King is captured on 2 sides (sandwich) outside the throne area, or on 4 sides on/next to the throne.",
      "The King is unarmed and cannot assist in capturing attackers.",
      "Empty throne and corners are hostile for regular captures."
    ]
  },
  ashton_tablut: {
    title: "Ashton Tablut (9×9)",
    bullets: [
      "Balanced tournament Tablut: 16 Attackers (black) vs 8 Defenders (white) + King.",
      "Defenders win when the King escapes to any of the four corner squares.",
      "Attackers win by surrounding the King on all four orthogonal sides.",
      "The King may assist in capturing attackers.",
      "Empty throne and corners are hostile for regular captures."
    ]
  },
  brandubh: {
    title: "Brandubh (7×7)",
    bullets: [
      "Fast Irish variant: 8 Attackers (black) vs 4 Defenders (white) + King.",
      "Defenders win when the King escapes to any of the four corner squares.",
      "King is captured on 2 sides (sandwich) outside the throne area, or on 4 sides on/next to the throne.",
      "The King may assist in capturing attackers.",
      "Only the King may stop on the throne or corners (empty throne is hostile)."
    ]
  }
};
