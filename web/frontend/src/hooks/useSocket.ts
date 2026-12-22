import { useEffect, useRef } from "react";
import type { CustomRules, GameState, PlayerInfo, RuleVariant, Side } from "../types/game";
import { io, Socket } from "socket.io-client";

interface SocketHandlers {
  onWaiting: () => void;
  onFriendRoomCreated?: (data: { code: string; token: string; rules: RuleVariant; time_sec: number; side?: "attackers" | "defenders" | "random" }) => void;
  onWaitingForFriend?: (data: { code: string }) => void;
  onError: (msg: string) => void;
  onMatchFound: (data: {
    roomId: string;
    rules: RuleVariant;
    rated: boolean;
    time_sec?: number;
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
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const s = io({ transports: ["polling"], upgrade: false });
    socketRef.current = s;
    s.on("waiting_for_opponent", () => handlersRef.current.onWaiting());
    s.on("friend_room_created", (d) => handlersRef.current.onFriendRoomCreated?.(d));
    s.on("waiting_for_friend", (d) => handlersRef.current.onWaitingForFriend?.(d));
    s.on("match_error", (d) => handlersRef.current.onError(d?.error ?? "Matchmaking error"));
    s.on("friend_room_error", (d) => handlersRef.current.onError(d?.message ?? "Invite link error"));
    s.on("match_found", (d) => handlersRef.current.onMatchFound(d));
    s.on("game_update", (d) => handlersRef.current.onGameUpdate(d));
    s.on("game_over_online", (d) => handlersRef.current.onGameOver(d));
    return () => {
      s.disconnect();
      socketRef.current = null;
    };
  }, []);

  return {
    findMatch: (rules: RuleVariant, rated: boolean) =>
      socketRef.current?.emit("find_match", { rules, rated }),
    cancelMatchmaking: () => socketRef.current?.emit("cancel_matchmaking"),
    createFriendRoom: (opts: {
      rules: RuleVariant;
      time_sec: number;
      side: "attackers" | "defenders" | "random";
      custom_rules?: CustomRules | null;
    }) => socketRef.current?.emit("create_friend_room", opts),
    joinFriendRoom: (code: string) => socketRef.current?.emit("join_friend_room", { code }),
    sendMove: (move: string) => socketRef.current?.emit("online_move", { move }),
    resign: () => socketRef.current?.emit("online_resign")
  };
}
