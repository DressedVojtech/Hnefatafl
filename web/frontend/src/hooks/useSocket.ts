import { useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import type { GameState, PlayerInfo, RuleVariant, Side } from "../types/game";

interface SocketHandlers {
  onWaiting: () => void;
  onError: (msg: string) => void;
  onMatchFound: (data: {
    roomId: string;
    rules: RuleVariant;
    rated: boolean;
    side: Side;
    players: { attackers: PlayerInfo; defenders: PlayerInfo };
    state: GameState;
    moves: string[];
  }) => void;
  onGameUpdate: (data: { moves: string[]; lastMove: string; state: GameState }) => void;
  onGameOver: (data: { winner: Side; reason: string }) => void;
}

export function useSocket(handlers: SocketHandlers) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const s = io({ transports: ["polling"], upgrade: false });
    socketRef.current = s;
    s.on("waiting_for_opponent", handlers.onWaiting);
    s.on("match_error", (d) => handlers.onError(d?.error ?? "Matchmaking error"));
    s.on("match_found", handlers.onMatchFound);
    s.on("game_update", handlers.onGameUpdate);
    s.on("game_over_online", handlers.onGameOver);
    return () => {
      s.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    findMatch: (rules: RuleVariant, rated: boolean) =>
      socketRef.current?.emit("find_match", { rules, rated }),
    cancelMatchmaking: () => socketRef.current?.emit("cancel_matchmaking"),
    sendMove: (move: string) => socketRef.current?.emit("online_move", { move }),
    resign: () => socketRef.current?.emit("online_resign")
  };
}
