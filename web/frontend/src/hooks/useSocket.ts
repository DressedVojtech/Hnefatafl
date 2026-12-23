import { API_BASE } from "../api/config";
import { useEffect, useRef } from "react";
import type { CustomRules, GameState, PlayerInfo, RuleVariant, Side } from "../types/game";
import { io, Socket } from "socket.io-client";

export interface IncomingChallenge {
  challenge_id: string;
  from_user_id: number;
  from_username: string;
  rules: RuleVariant;
  time_sec: number;
  challenger_side?: "attackers" | "defenders" | "random";
}
export interface SentChallenge {
  challenge_id: string;
  target_username: string;
  rules: RuleVariant;
  time_sec: number;
}

interface SocketHandlers {
  onWaiting: () => void;
  onFriendRoomCreated?: (d: { code: string; token: string; rules: RuleVariant;
    time_sec: number; side?: "attackers" | "defenders" | "random" }) => void;
  onWaitingForFriend?: (d: { code: string }) => void;
  onOnlineFriends?: (userIds: number[]) => void;
  onChallengeSent?: (d: SentChallenge) => void;
  onIncomingChallenge?: (d: IncomingChallenge) => void;
  onChallengeClosed?: (challengeId: string) => void;
  onChallengeDeclined?: (d: { challenge_id: string; by_username: string }) => void;
  onChallengeError?: (msg: string, challengeId?: string) => void;
  onError: (msg: string) => void;
  onMatchFound: (d: { roomId: string; rules: RuleVariant; time_sec?: number;
    rated: boolean; side: Side; players: { attackers: PlayerInfo; defenders: PlayerInfo };
    state: GameState; moves: string[] }) => void;
  onGameUpdate: (d: { moves: string[]; lastMove: string; state: GameState }) => void;
  onGameOver: (d: { winner: Side; reason: string }) => void;
}

export function useSocket(handlers: SocketHandlers, reconnectEpoch = 0) {
  const ref = useRef<Socket | null>(null);
  const h = useRef(handlers);
  h.current = handlers;
  useEffect(() => {
    const s = io(API_BASE || undefined, { transports: ["polling"], upgrade: false, withCredentials: true });
    ref.current = s;
    s.on("connect", () => s.emit("register_user"));
    s.on("waiting_for_opponent", () => h.current.onWaiting());
    s.on("friend_room_created", (d) => h.current.onFriendRoomCreated?.(d));
    s.on("waiting_for_friend", (d) => h.current.onWaitingForFriend?.(d));
    s.on("online_friends", (d) => h.current.onOnlineFriends?.(d?.user_ids ?? []));
    s.on("friend_challenge_sent", (d) => h.current.onChallengeSent?.(d));
    s.on("incoming_friend_challenge", (d) => h.current.onIncomingChallenge?.(d));
    s.on("friend_challenge_closed", (d) => h.current.onChallengeClosed?.(d?.challenge_id ?? ""));
    s.on("friend_challenge_declined", (d) => h.current.onChallengeDeclined?.(d));
    s.on("friend_challenge_error", (d) =>
      h.current.onChallengeError?.(d?.message ?? "Challenge error", d?.challenge_id));
    s.on("match_error", (d) => h.current.onError(d?.error ?? "Matchmaking error"));
    s.on("friend_room_error", (d) => h.current.onError(d?.message ?? "Invite link error"));
    s.on("match_found", (d) => h.current.onMatchFound(d));
    s.on("game_update", (d) => h.current.onGameUpdate(d));
    s.on("game_over_online", (d) => h.current.onGameOver(d));
    return () => { s.disconnect(); ref.current = null; };
  }, [reconnectEpoch]);
  return {
    findMatch: (rules: RuleVariant, rated: boolean) =>
      ref.current?.emit("find_match", { rules, rated }),
    cancelMatchmaking: () => ref.current?.emit("cancel_matchmaking"),
    createFriendRoom: (opts: { rules: RuleVariant; time_sec: number;
      side: "attackers" | "defenders" | "random"; custom_rules?: CustomRules | null }) =>
      ref.current?.emit("create_friend_room", opts),
    joinFriendRoom: (code: string) => ref.current?.emit("join_friend_room", { code }),
    getOnlineFriends: () => ref.current?.emit("get_online_friends"),
    challengeFriend: (opts: { target_user_id: number; rules: RuleVariant;
      time_sec: number; side: "attackers" | "defenders" | "random" }) =>
      ref.current?.emit("challenge_friend", opts),
    acceptFriendChallenge: (challenge_id: string) =>
      ref.current?.emit("accept_friend_challenge", { challenge_id }),
    declineFriendChallenge: (challenge_id: string) =>
      ref.current?.emit("decline_friend_challenge", { challenge_id }),
    cancelFriendChallenge: (challenge_id: string) =>
      ref.current?.emit("cancel_friend_challenge", { challenge_id }),
    sendMove: (move: string) => ref.current?.emit("online_move", { move }),
    resign: () => ref.current?.emit("online_resign"),
  };
}
