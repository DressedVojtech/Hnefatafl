import { useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import type { CustomRules, GameState, PlayerInfo, RuleVariant, Side } from "../types/game";

export interface IncomingFriendChallenge {
  fromId: number;
  fromUsername: string;
  fromElo?: number;
  rules: RuleVariant;
  timeSec: number;
  rated: boolean;
}

interface SocketHandlers {
  onWaiting: () => void;
  onFriendRoomCreated?: (data: { code: string; rules: RuleVariant; time_sec: number }) => void;
  onWaitingForFriend?: (data: { code: string }) => void;
  onFriendChallengeReceived?: (data: IncomingFriendChallenge) => void;
  onFriendChallengeDeclined?: (data: { message?: string }) => void;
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
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const emitWhenConnected = (event: string, payload?: unknown) => {
    const s = socketRef.current;
    if (!s) return;
    if (s.connected) {
      s.emit(event, payload);
      return;
    }
    s.connect();
    s.once("connect", () => s.emit(event, payload));
  };

  useEffect(() => {
    const s = io({ transports: ["polling"], upgrade: false });
    socketRef.current = s;
    s.on("waiting_for_opponent", () => handlersRef.current.onWaiting());
    s.on("friend_room_created", (d) => handlersRef.current.onFriendRoomCreated?.(d));
    s.on("waiting_for_friend", (d) => handlersRef.current.onWaitingForFriend?.(d));
    s.on("friend_challenge_received", (d) => handlersRef.current.onFriendChallengeReceived?.(d));
    s.on("friend_challenge_declined", (d) => handlersRef.current.onFriendChallengeDeclined?.(d));
    s.on("error_msg", (d) => handlersRef.current.onError(d?.message ?? "Request failed."));
    s.on("match_error", (d) => handlersRef.current.onError(d?.error ?? "Matchmaking error"));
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
      emitWhenConnected("find_match", { rules, rated }),
    cancelMatchmaking: () => emitWhenConnected("cancel_matchmaking"),
    createFriendRoom: (opts: {
      rules: RuleVariant;
      time_sec: number;
      side: "attackers" | "defenders" | "random";
      custom_rules?: CustomRules | null;
    }) => emitWhenConnected("create_friend_room", opts),
    joinFriendRoom: (code: string) => emitWhenConnected("join_friend_room", { code }),
    challengeFriend: (opts: {
      friendId: number;
      rules: RuleVariant;
      timeSec: number;
      rated: boolean;
    }) => emitWhenConnected("challenge_friend", opts),
    acceptFriendChallenge: (opts: {
      fromId: number;
      rules: RuleVariant;
      timeSec: number;
      rated: boolean;
    }) => emitWhenConnected("accept_friend_challenge", opts),
    declineFriendChallenge: (fromId: number) =>
      emitWhenConnected("decline_friend_challenge", { fromId }),
    sendMove: (move: string) => emitWhenConnected("online_move", { move }),
    resign: () => emitWhenConnected("online_resign")
  };
}
