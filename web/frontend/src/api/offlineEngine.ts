import { Capacitor, registerPlugin } from "@capacitor/core";

export interface HnefataflEnginePlugin {
  execute(options: { command: string }): Promise<{ output: string }>;
}

const HnefataflEngine = registerPlugin<HnefataflEnginePlugin>("HnefataflEngine");

export type OfflineRuleSet = "copenhagen" | "fetlar" | "edge_escape";
export type OfflineResult = "ongoing" | "attackers_win" | "defenders_win" | "draw";

export interface GoResult {
  bestMove: string | null;
  score: number | null;
  depthReached: number | null;
  pv: string[];
  result: OfflineResult;
}

export const isOfflineEngineAvailable = (): boolean =>
  Capacitor.isNativePlatform();

export async function runEngineCommand(command: string): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error("Offline C++ engine is only available in the native app.");
  }
  const { output } = await HnefataflEngine.execute({ command });
  return output;
}

function parseResult(output: string): OfflineResult {
  const m = output.match(/info result (attackers_win|defenders_win|draw)/);
  return (m ? m[1] : "ongoing") as OfflineResult;
}

export async function setOfflineRules(rules: OfflineRuleSet): Promise<void> {
  await runEngineCommand(`rules ${rules}`);
}

export async function setOfflinePosition(moves: string[] = []): Promise<void> {
  const cmd = moves.length > 0 ? `position startpos moves ${moves.join(" ")}` : "position startpos";
  const out = await runEngineCommand(cmd);
  if (out.includes("error")) {
    throw new Error(out.trim());
  }
}

export async function getOfflineLegalMoves(): Promise<string[]> {
  const out = await runEngineCommand("moves");
  const idx = out.indexOf(":");
  if (idx === -1) return [];
  const rest = out.slice(idx + 1).trim();
  return rest ? rest.split(/\s+/) : [];
}

export async function playOfflineMove(move: string): Promise<{ ok: boolean; result: OfflineResult }> {
  const out = await runEngineCommand(`move ${move}`);
  if (!out.startsWith("ok ")) {
    return { ok: false, result: parseResult(out) };
  }
  return { ok: true, result: parseResult(out) };
}

export async function getOfflineBestMove(depth = 4): Promise<GoResult> {
  const out = await runEngineCommand(`go depth ${depth}`);
  const result = parseResult(out);
  const bmMatch = out.match(/bestmove\s+(\S+)/);
  const bestMove = bmMatch && bmMatch[1] !== "none" ? bmMatch[1] : null;
  const scoreMatch = out.match(/\bscore\s+(-?\d+)/);
  const depthMatch = out.match(/\bdepth\s+(\d+)/);
  const pvMatch = out.match(/\bpv\s+([^\n]+)/);
  return {
    bestMove,
    score: scoreMatch ? Number(scoreMatch[1]) : null,
    depthReached: depthMatch ? Number(depthMatch[1]) : null,
    pv: pvMatch ? pvMatch[1].trim().split(/\s+/) : [],
    result,
  };
}

export async function getOfflineEval(): Promise<{ score: number | null; result: OfflineResult }> {
  const out = await runEngineCommand("eval");
  const scoreMatch = out.match(/\beval\s+(-?\d+)/);
  return {
    score: scoreMatch ? Number(scoreMatch[1]) : null,
    result: parseResult(out),
  };
}
