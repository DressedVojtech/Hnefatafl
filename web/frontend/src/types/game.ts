export type Side = "attackers" | "defenders";

export type GameMode =
  | "human-vs-bot-def"
  | "human-vs-bot-att"
  | "bot-vs-bot"
  | "human-vs-human"
  | "online-random" | "friend" | "invite";

export type RuleVariant =
  | "copenhagen"
  | "fetlar"
  | "edge_escape"
  | "tawlbwrdd"
  | "tablut"
  | "ashton_tablut"
  | "brandubh"
  | "custom";

export type GameResult =
  | "ongoing"
  | "attackers_win"
  | "defenders_win"
  | "draw"
  | "gameover";

export interface CustomRules {
  boardSize: 7 | 9 | 11;
  kingCanEscapeToCorners: boolean;
  fourSideKingCapture: boolean;
  kingCanAssistCapture: boolean;
  hostileThrone: boolean;
  throneHostileToKing: boolean;
  shieldWallCaptures: boolean;
  exitFortWins: boolean;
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
  username: string;
  elo: number;
}

export interface GameState {
  board: string[][];
  sideToMove: Side;
  legalMoves: string[];
  evalScore: number;
  bestMove: string | null;
  pv: string[];
  nodes: number;
  timeMs: number;
  result: GameResult;
}

export interface ReviewResponse {
  positions: GameState[];
  depth: number;
  rules: RuleVariant;
}
