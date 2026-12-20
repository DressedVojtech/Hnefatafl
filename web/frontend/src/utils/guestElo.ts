export interface GuestEloState {
  rating: number;
  gamesPlayed: number;
}

const STORAGE_KEY = "hnefatafl_guest_elo_v1";
const PROVISIONAL_GAMES_THRESHOLD = 10;

export function getGuestElo(): GuestEloState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { rating: 1200, gamesPlayed: 0 };
    const parsed = JSON.parse(raw);
    if (typeof parsed.rating === "number" && typeof parsed.gamesPlayed === "number") {
      return parsed;
    }
  } catch {
    // ignorovat chyby storage (např. anonymní režim)
  }
  return { rating: 1200, gamesPlayed: 0 };
}

export function formatElo(rating: number, gamesPlayed: number): string {
  const rounded = Math.round(rating);
  return gamesPlayed < PROVISIONAL_GAMES_THRESHOLD ? `${rounded}?` : `${rounded}`;
}

export function updateGuestElo(opponentRating: number, score: 1 | 0.5 | 0): GuestEloState {
  const current = getGuestElo();
  const k = current.gamesPlayed < 5 ? 128 : current.gamesPlayed < PROVISIONAL_GAMES_THRESHOLD ? 64 : 32;
  const expected = 1 / (1 + Math.pow(10, (opponentRating - current.rating) / 400));
  const next: GuestEloState = {
    rating: Math.max(100, Math.round(current.rating + k * (score - expected))),
    gamesPlayed: current.gamesPlayed + 1,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignorovat chyby storage
  }
  return next;
}
