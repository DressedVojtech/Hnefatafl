export type RuleVariant =
  | "copenhagen"
  | "fetlar"
  | "brandubh"
  | "ardri"
  | "tablut"
  | "tawlbwrdd"
  | "custom";

export type Side = "attackers" | "defenders";

export type GameMode =
  | "human-vs-bot-att"
  | "human-vs-bot-def"
  | "local-2p"
  | "bot-vs-bot"
  | "online-random"
  | "invite"
  | "friend";

export interface CustomRules {
  boardSize: number;
  kingCanEscapeToCorners: boolean;
  kingCanAssistCapture: boolean;
  shieldwallEnabled: boolean;
  edgeFortressEnabled: boolean;
  berserkEnabled: boolean;
}

export interface GameConfig {
  mode: GameMode;
  rules: RuleVariant;
  timeSec: number;
  depth: number;
  noise: number;
  rated: boolean;
  customRules: CustomRules | null;
}

export interface PlayerInfo {
  userId?: number | null;
  username: string;
  elo?: number | null;
  rating?: number | null;
}

export interface GameState {
  board: number[][];
  size: number;
  turn: Side;
  moveCount: number;
  status: "playing" | "attackers_win" | "defenders_win" | "draw";
  legalMoves?: string[];
  lastMove?: string | null;
}