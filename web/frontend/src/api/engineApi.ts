import { apiUrl } from "./config";
import type { CustomRules, GameState, ReviewResponse, RuleVariant } from "../types/game";

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(apiUrl(url), {
    credentials: "include",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${url}`);
  }
  return res.json() as Promise<T>;
}

export function fetchState(
  moves: string[],
  rules: RuleVariant,
  customRules: CustomRules | null
): Promise<GameState> {
  return postJson<GameState>("/api/state", { moves, rules, customRules });
}

export function analyzePosition(
  moves: string[],
  rules: RuleVariant,
  customRules: CustomRules | null,
  depth: number,
  noise: number
): Promise<GameState> {
  return postJson<GameState>("/api/analyze", { moves, rules, customRules, depth, noise });
}

export function fetchGameReview(
  moves: string[],
  rules: RuleVariant,
  customRules: CustomRules | null,
  depth: number,
  skeleton = false
): Promise<ReviewResponse> {
  return postJson<ReviewResponse>("/api/review", { moves, rules, customRules, depth, skeleton });
}
