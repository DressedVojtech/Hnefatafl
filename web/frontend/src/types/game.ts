export type RuleVariant =
  | "copenhagen"
  | "fetlar"
  | "brandubh"
  | "ardri"
  | "tablut"
  | "ashton_tablut"
  | "tawlbwrdd"
  | "edge_escape"
  | "custom";

export type Side = "attackers" | "defenders";

export type GameResult = "ongoing" | "attackers_win" | "defenders_win" | "draw" | "gameover";

export type GameMode =
  | "human-vs-bot-att"
  | "human-vs-bot-def"
  | "human-vs-human"
  | "local-2p"
  | "bot-vs-bot"
  | "online-random"
  | "invite"
  | "friend";

export interface CustomRules {
  boardSize: number;
  kingCanEscapeToCorners: boolean;
  kingCanAssistCapture: boolean;
  fourSideKingCapture: boolean;
  hostileThrone: boolean;
  throneHostileToKing: boolean;
  shieldWallCaptures: boolean;
  exitFortWins: boolean;
  shieldwallEnabled?: boolean;
  edgeFortressEnabled?: boolean;
  berserkEnabled?: boolean;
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
  board: string[][];
  size: number;
  turn: Side;
  sideToMove: Side;
  moveCount: number;
  status: "playing" | "attackers_win" | "defenders_win" | "draw";
  result: GameResult;
  legalMoves: string[];
  lastMove?: string | null;
  evalScore: number;
  bestMove: string | null;
  pv: string[];
}

export interface ReviewMoveAnalysis {
  ply: number;
  move: string;
  side: Side;
  evalBefore: number;
  evalAfter: number;
  bestMove: string | null;
  classification?: string;
}

export interface ReviewResponse {
  moves: ReviewMoveAnalysis[];
  positions: GameState[];
  summary?: Record<string, unknown>;
}