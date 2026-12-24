import { apiUrl } from "./config";
export interface RatingEntry {
  time_sec: number;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface AuthUser {
  id: number;
  username: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  ratings?: Record<string, RatingEntry>;
  created_at?: string;
  avatar_url?: string | null;
}

export interface FriendUser {
  id: number;
  username: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  avatar_url?: string | null;
}

export interface EloHistoryPoint {
  elo: number;
  createdAt: string;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const res = await fetch(apiUrl("/api/auth/me"), { credentials: "include" });
  if (!res.ok) return null;
  const data = await res.json();
  return data.user ?? null;
}

export async function getEloHistory(rules = "copenhagen"): Promise<Record<string, EloHistoryPoint[]>> {
  const res = await fetch(apiUrl("/api/profile/history"), { credentials: "include" });
  if (!res.ok) return {};
  const data = await res.json();
  return data.history ?? {};
}

export async function registerUser(username: string, email: string, password: string): Promise<{ message: string }> {
  const res = await fetch(apiUrl("/api/auth/register"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ username, email, password })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Registration failed.");
  return { message: data.message || "Check your email to verify your account." };
}

export async function loginUser(username: string, password: string, remember = true): Promise<AuthUser> {
  const res = await fetch(apiUrl("/api/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ username, password, remember })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Login failed.");
  return data.user;
}

export async function logoutUser(): Promise<void> {
  await fetch(apiUrl("/api/auth/logout"), { method: "POST", credentials: "include" });
}

export async function changePassword(oldPassword: string, newPassword: string): Promise<void> {
  const res = await fetch(apiUrl("/api/profile/password"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ oldPassword, newPassword })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Password change failed.");
}

export async function getFriends(): Promise<FriendUser[]> {
  const res = await fetch(apiUrl("/api/friends"), { credentials: "include" });
  if (!res.ok) return [];
  const data = await res.json();
  return data.friends ?? [];
}

export async function addFriend(username: string): Promise<void> {
  const res = await fetch(apiUrl("/api/friends/add"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ username })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not add friend.");
}

export async function removeFriend(friendId: number): Promise<void> {
  await fetch(apiUrl("/api/friends/remove"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ friendId })
  });
}


export async function forgotPassword(email: string): Promise<string> {
  const res = await fetch(apiUrl("/api/auth/forgot-password"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to send reset email.");
  return data.message || "Reset email sent.";
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const res = await fetch(apiUrl("/api/auth/reset-password"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, newPassword })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Password reset failed.");
}

export async function verifyEmail(token: string): Promise<AuthUser> {
  const res = await fetch(apiUrl("/api/auth/verify-email"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ token })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Email verification failed.");
  return data.user;
}


export async function checkPendingVerification(): Promise<AuthUser | null> {
  const res = await fetch(apiUrl("/api/auth/check-pending"), {
    method: "GET",
    credentials: "include"
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.verified && data.user ? data.user : null;
}


export interface FriendsOverview {
  friends: FriendUser[];
  incoming: FriendUser[];
  outgoing: FriendUser[];
}

export async function getFriendsOverview(): Promise<FriendsOverview> {
  const res = await fetch(apiUrl("/api/friends"), { credentials: "include" });
  if (!res.ok) return { friends: [], incoming: [], outgoing: [] };
  const data = await res.json();
  return {
    friends: data.friends ?? [],
    incoming: data.incoming ?? [],
    outgoing: data.outgoing ?? [],
  };
}

export async function respondFriendRequest(friendId: number, accept: boolean): Promise<void> {
  const res = await fetch(apiUrl("/api/friends/respond"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ friendId, accept }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Failed to respond to request.");
  }
}


export interface GameHistoryItem {
  mode?: string | null;
  side?: string | null;
  opponent_name?: string | null;
  opponent_elo?: number | null;
  id: string;
  rules: string;
  time_sec: number;
  is_rated: number;
  attackers_id: number | null;
  defenders_id: number | null;
  attackers_name: string;
  defenders_name: string;
  attackers_elo: number | null;
  defenders_elo: number | null;
  result: string;
  reason: string;
  created_at: string;
}

export interface GameDetail extends GameHistoryItem {
  moves: string;
  moves_list: string[];
  pgn: string;
}

export async function getGameHistory(): Promise<GameHistoryItem[]> {
  const res = await fetch(apiUrl("/api/games/history"), { credentials: "include" });
  if (!res.ok) return [];
  const data = await res.json();
  return data.games ?? [];
}

export async function getGameDetail(gameId: string): Promise<GameDetail | null> {
  const res = await fetch(apiUrl(`/api/games/${encodeURIComponent(gameId)}`), { credentials: "include" });
  if (!res.ok) return null;
  const data = await res.json();
  return data.game ?? null;
}


export type FriendRelation = "self" | "none" | "friends" | "outgoing_pending" | "incoming_pending";

export interface PublicUserProfileResponse {
  user: AuthUser & { mode_ratings?: Record<string, Record<string, { elo: number; wins: number; losses: number; draws: number; provisional?: boolean }>> };
  relation: FriendRelation;
  games: GameHistoryItem[];
}

export async function searchUsers(query: string): Promise<FriendUser[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await fetch(apiUrl(`/api/users/search?q=${encodeURIComponent(q)}`), { credentials: "include" });
  if (!res.ok) return [];
  const data = await res.json();
  return data.users ?? [];
}

export async function getPublicUserProfile(username: string): Promise<PublicUserProfileResponse | null> {
  const res = await fetch(apiUrl(`/api/users/${encodeURIComponent(username)}`), { credentials: "include" });
  if (!res.ok) return null;
  return res.json();
}


export interface SaveGamePayload {
  rules: string;
  time_sec: number;
  is_rated: boolean;
  mode: "vs_bot" | "local" | "bot_vs_bot";
  side?: "attackers" | "defenders";
  opponent_name?: string;
  opponent_elo?: number | null;
  attackers_name?: string;
  defenders_name?: string;
  attackers_elo?: number | null;
  defenders_elo?: number | null;
  result: string;
  reason?: string;
  moves: string[];
}

export async function saveGameRecord(payload: SaveGamePayload): Promise<string | null> {
  const res = await fetch(apiUrl("/api/games"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload)
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.gameId ?? data.id ?? null;
}


export async function requestAccountDeletion(password: string): Promise<string> {
  const res = await fetch(apiUrl("/api/profile/delete-request"), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to send confirmation email.");
  return data.message || "Confirmation email sent.";
}

export async function checkDeleteAccountToken(token: string): Promise<string> {
  const res = await fetch(apiUrl(`/api/auth/delete-account/check?token=${encodeURIComponent(token)}`), {
    credentials: "include",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Deletion link is invalid or expired.");
  return data.username;
}

export async function confirmAccountDeletion(token: string): Promise<string> {
  const res = await fetch(apiUrl("/api/auth/delete-account"), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to delete account.");
  return data.message || "Account permanently deleted.";
}

export async function uploadAvatar(file: File): Promise<AuthUser> {
  const bitmap = await createImageBitmap(file);
  const size = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - size) / 2;
  const sy = (bitmap.height - size) / 2;
  const outSize = Math.min(500, size);

  const canvas = document.createElement("canvas");
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported.");
  ctx.drawImage(bitmap, sx, sy, size, size, 0, 0, outSize, outSize);
  bitmap.close();

  const image = canvas.toDataURL("image/webp", 0.85);
  const res = await fetch(apiUrl("/api/profile/avatar"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ image }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Avatar upload failed.");
  return data.user;
}
