import { apiUrl } from "./config";

const STORAGE_KEY = "hnefatafl_offline_games_v1";

export interface OfflineGameRecord {
  clientId: string;
  rules: string;
  moves: string[];
  result: string;
  playerSide: "attackers" | "defenders";
  botDepth: number;
  createdAt: string;
  synced: boolean;
}

export function loadOfflineGames(): OfflineGameRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as OfflineGameRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineGames(games: OfflineGameRecord[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(games));
}

export function addOfflineGame(
  game: Omit<OfflineGameRecord, "clientId" | "createdAt" | "synced">
): OfflineGameRecord {
  const record: OfflineGameRecord = {
    ...game,
    clientId: typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    createdAt: new Date().toISOString(),
    synced: false,
  };
  const games = loadOfflineGames();
  games.unshift(record);
  saveOfflineGames(games);
  return record;
}

export async function syncOfflineGames(): Promise<number> {
  const games = loadOfflineGames();
  let syncedCount = 0;

  for (const g of games) {
    if (g.synced) continue;
    try {
      const res = await fetch(apiUrl("/api/games"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          clientId: g.clientId,
          rules: g.rules,
          moves: g.moves,
          result: g.result,
          mode: "bot_offline",
          botDepth: g.botDepth,
          playerSide: g.playerSide,
          createdAt: g.createdAt,
        }),
      });
      if (res.ok) {
        g.synced = true;
        syncedCount += 1;
      }
    } catch {
      // Offline nebo server nedostupný – necháme frontu na příští pokus
      break;
    }
  }

  if (syncedCount > 0) {
    saveOfflineGames(games);
  }
  return syncedCount;
}
