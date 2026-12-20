import type { AuthUser, EloHistoryPoint, GameDetail, RatingEntry } from "../api/authApi";
import type { CustomRules, GameMode } from "../types/game";

export interface GuestEloState {
  rating: number;
  gamesPlayed: number;
}

export type GuestConsent = "accepted" | "declined" | null;

export interface GuestModeRating {
  elo: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface GuestStoredGame extends GameDetail {
  custom_rules?: CustomRules | null;
}

interface GuestStoredData {
  overall: GuestEloState;
  ratings: Record<string, GuestModeRating>;
  history: Record<string, EloHistoryPoint[]>;
  games: GuestStoredGame[];
}

export const GUEST_STORAGE_EVENT = "hnefatafl-guest-updated";

const STORAGE_KEY = "hnefatafl_guest_elo_v1";
const PROFILE_KEY = "hnefatafl_guest_profile_v1";
const CONSENT_COOKIE = "hnefatafl_guest_consent";
const SUMMARY_COOKIE = "hnefatafl_guest_elo";
const PROVISIONAL_GAMES_THRESHOLD = 10;
const MAX_STORED_GAMES = 100;
const TIME_CONTROLS = ["180", "300", "600", "0"];

function notifyGuestStorage(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(GUEST_STORAGE_EVENT));
  }
}

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${encodeURIComponent(name)}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

function setCookie(name: string, value: string, maxAgeDays: number): void {
  if (typeof document === "undefined") return;
  const maxAge = Math.max(0, Math.round(maxAgeDays * 86400));
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";
  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax${secure}`;
}

function deleteCookie(name: string): void {
  if (typeof document === "undefined") return;
  document.cookie = `${encodeURIComponent(name)}=; path=/; max-age=0; SameSite=Lax`;
}

export function getGuestConsent(): GuestConsent {
  const val = getCookie(CONSENT_COOKIE);
  if (val === "accepted" || val === "declined") return val;
  return null;
}

export function setGuestConsent(consent: "accepted" | "declined"): void {
  setCookie(CONSENT_COOKIE, consent, 365);
  notifyGuestStorage();
}

function emptyGuestData(): GuestStoredData {
  return {
    overall: { rating: 1200, gamesPlayed: 0 },
    ratings: {},
    history: {},
    games: [],
  };
}

function readGuestData(): GuestStoredData {
  const fallback = emptyGuestData();
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GuestStoredData>;
      const overall =
        parsed.overall &&
        typeof parsed.overall.rating === "number" &&
        typeof parsed.overall.gamesPlayed === "number"
          ? parsed.overall
          : fallback.overall;
      return {
        overall,
        ratings: parsed.ratings && typeof parsed.ratings === "object" ? parsed.ratings : {},
        history: parsed.history && typeof parsed.history === "object" ? parsed.history : {},
        games: Array.isArray(parsed.games) ? parsed.games : [],
      };
    }
    const legacy = localStorage.getItem(STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy);
      if (typeof parsed.rating === "number" && typeof parsed.gamesPlayed === "number") {
        return { ...fallback, overall: parsed };
      }
    }
  } catch {
    // ignorovat chyby storage (např. anonymní režim)
  }
  return fallback;
}

function writeGuestData(data: GuestStoredData): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(data));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data.overall));
    setCookie(SUMMARY_COOKIE, `${Math.round(data.overall.rating)}:${data.overall.gamesPlayed}`, 365);
  } catch {
    // ignorovat chyby storage
  }
  notifyGuestStorage();
}

export function getGuestElo(): GuestEloState {
  return readGuestData().overall;
}

export function formatElo(rating: number, gamesPlayed: number): string {
  const rounded = Math.round(rating);
  return gamesPlayed < PROVISIONAL_GAMES_THRESHOLD ? `${rounded}?` : `${rounded}`;
}

export function estimateBotElo(depth: number, noise: number): number {
  if (depth >= 5) return 2200;
  if (depth === 4) {
    if (noise <= 5) return 2000;
    if (noise <= 15) return 1800;
    return 1600;
  }
  if (depth === 3) {
    return noise <= 60 ? 1400 : 1200;
  }
  if (noise <= 160) return 1000;
  if (noise <= 240) return 800;
  return 600;
}

function computeNextElo(rating: number, gamesPlayed: number, opponentRating: number, score: 1 | 0.5 | 0): number {
  const k = gamesPlayed < 5 ? 128 : gamesPlayed < PROVISIONAL_GAMES_THRESHOLD ? 64 : 32;
  const expected = 1 / (1 + Math.pow(10, (opponentRating - rating) / 400));
  return Math.max(100, Math.round(rating + k * (score - expected)));
}

export function updateGuestElo(opponentRating: number, score: 1 | 0.5 | 0): GuestEloState {
  const data = readGuestData();
  if (getGuestConsent() !== "accepted") {
    return data.overall;
  }
  const next: GuestEloState = {
    rating: computeNextElo(data.overall.rating, data.overall.gamesPlayed, opponentRating, score),
    gamesPlayed: data.overall.gamesPlayed + 1,
  };
  data.overall = next;
  writeGuestData(data);
  return next;
}

export function getGuestRatingsForRules(rules: string): Record<string, GuestModeRating> {
  const data = readGuestData();
  const out: Record<string, GuestModeRating> = {};
  for (const tc of TIME_CONTROLS) {
    out[tc] = data.ratings[`${rules}:${tc}`] ?? { elo: 1200, wins: 0, losses: 0, draws: 0 };
  }
  return out;
}

export function getGuestEloHistory(rules: string): Record<string, EloHistoryPoint[]> {
  const data = readGuestData();
  const out: Record<string, EloHistoryPoint[]> = {};
  for (const tc of TIME_CONTROLS) {
    out[tc] = data.history[`${rules}:${tc}`] ?? [];
  }
  return out;
}

export function getGuestGames(): GuestStoredGame[] {
  return readGuestData().games;
}

export function getGuestGameById(gameId: string): GuestStoredGame | null {
  return readGuestData().games.find((g) => g.id === gameId) ?? null;
}

export function deleteGuestGame(gameId: string): void {
  const data = readGuestData();
  data.games = data.games.filter((g) => g.id !== gameId);
  writeGuestData(data);
}

export function buildGuestAuthUser(rules = "copenhagen"): AuthUser {
  const data = readGuestData();
  let wins = 0;
  let losses = 0;
  let draws = 0;
  for (const r of Object.values(data.ratings)) {
    wins += r.wins;
    losses += r.losses;
    draws += r.draws;
  }
  const modeRatings = getGuestRatingsForRules(rules);
  const ratings: Record<string, RatingEntry> = {};
  for (const tc of TIME_CONTROLS) {
    const r = modeRatings[tc];
    ratings[tc] = {
      time_sec: Number(tc),
      elo: r.elo,
      wins: r.wins,
      losses: r.losses,
      draws: r.draws,
    };
  }
  return {
    id: 0,
    username: "Guest",
    elo: data.overall.rating,
    wins,
    losses,
    draws,
    ratings,
  };
}

export interface RecordGuestGameInput {
  rules: string;
  timeSec: number;
  mode: GameMode;
  result: "attackers_win" | "defenders_win" | "draw";
  reason: string;
  moves: string[];
  pgn?: string;
  opponentName: string;
  opponentElo: number;
  guestSide: "attackers" | "defenders";
  affectsElo?: boolean;
  attackersName?: string;
  defendersName?: string;
  attackersElo?: number | null;
  defendersElo?: number | null;
  customRules?: CustomRules | null;
}

export function recordGuestGame(input: RecordGuestGameInput): GuestStoredGame | null {
  if (getGuestConsent() !== "accepted") return null;

  const data = readGuestData();
  const affectsElo = input.affectsElo !== false;
  const guestBeforeElo = data.overall.rating;

  if (affectsElo) {
    const score: 1 | 0.5 | 0 =
      input.result === "draw"
        ? 0.5
        : (input.result === "attackers_win" && input.guestSide === "attackers") ||
            (input.result === "defenders_win" && input.guestSide === "defenders")
          ? 1
          : 0;

    const key = `${input.rules}:${input.timeSec}`;
    const prevMode = data.ratings[key] ?? { elo: 1200, wins: 0, losses: 0, draws: 0 };
    const modeGames = prevMode.wins + prevMode.losses + prevMode.draws;
    const nextModeElo = computeNextElo(prevMode.elo, modeGames, input.opponentElo, score);
    data.ratings[key] = {
      elo: nextModeElo,
      wins: prevMode.wins + (score === 1 ? 1 : 0),
      losses: prevMode.losses + (score === 0 ? 1 : 0),
      draws: prevMode.draws + (score === 0.5 ? 1 : 0),
    };

    const nowIso = new Date().toISOString();
    const existingHist = data.history[key] ? [...data.history[key]] : [];
    if (existingHist.length === 0) {
      existingHist.push({ elo: prevMode.elo, createdAt: nowIso });
    }
    existingHist.push({ elo: nextModeElo, createdAt: nowIso });
    data.history[key] = existingHist;

    data.overall = {
      rating: computeNextElo(data.overall.rating, data.overall.gamesPlayed, input.opponentElo, score),
      gamesPlayed: data.overall.gamesPlayed + 1,
    };
  }

  const nowIso = new Date().toISOString();
  const game: GuestStoredGame = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    rules: input.rules,
    time_sec: input.timeSec,
    is_rated: 0,
    attackers_id: null,
    defenders_id: null,
    attackers_name: input.attackersName ?? (input.guestSide === "attackers" ? "Guest" : input.opponentName),
    defenders_name: input.defendersName ?? (input.guestSide === "defenders" ? "Guest" : input.opponentName),
    attackers_elo:
      input.attackersElo !== undefined
        ? input.attackersElo
        : input.guestSide === "attackers"
          ? guestBeforeElo
          : input.opponentElo,
    defenders_elo:
      input.defendersElo !== undefined
        ? input.defendersElo
        : input.guestSide === "defenders"
          ? guestBeforeElo
          : input.opponentElo,
    result: input.result,
    reason: input.reason,
    created_at: nowIso,
    moves: input.moves.join(" "),
    moves_list: [...input.moves],
    pgn: input.pgn ?? input.moves.join(" "),
    custom_rules: input.customRules ?? null,
  };

  data.games = [game, ...data.games].slice(0, MAX_STORED_GAMES);
  writeGuestData(data);
  return game;
}

export function clearGuestData(): void {
  try {
    localStorage.removeItem(PROFILE_KEY);
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignorovat chyby storage
  }
  deleteCookie(SUMMARY_COOKIE);
  notifyGuestStorage();
}
