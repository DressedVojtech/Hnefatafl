import { useCallback, useEffect, useRef, type MutableRefObject } from "react";
import { saveGameRecord, type AuthUser } from "../api/authApi";
import { addOfflineGame } from "../api/offlineGames";
import type { GameConfig, PlayerInfo, Side } from "../types/game";
import { estimateBotElo, recordGuestGame } from "../utils/guestElo";

interface UseGamePersistenceParams {
  user: AuthUser | null;
  config: GameConfig | null;
  moves: string[];
  moveNotations: string[];
  myOnlineSide: Side | null;
  onlinePlayers: { attackers: PlayerInfo; defenders: PlayerInfo } | null;
  refreshUser: () => void;
}

export function useGamePersistence({
  user,
  config,
  moves,
  moveNotations,
  myOnlineSide,
  onlinePlayers,
  refreshUser,
}: UseGamePersistenceParams) {
  const configRef = useRef<GameConfig | null>(config);
  const movesRef = useRef<string[]>(moves);
  const moveNotationsRef = useRef<string[]>(moveNotations);
  const userRef = useRef<AuthUser | null>(user);
  const myOnlineSideRef = useRef<Side | null>(myOnlineSide);
  const onlinePlayersRef = useRef<{ attackers: PlayerInfo; defenders: PlayerInfo } | null>(onlinePlayers);
  const gameSavedRef = useRef(false);

  useEffect(() => { configRef.current = config; }, [config]);
  useEffect(() => { movesRef.current = moves; }, [moves]);
  useEffect(() => { moveNotationsRef.current = moveNotations; }, [moveNotations]);
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { myOnlineSideRef.current = myOnlineSide; }, [myOnlineSide]);
  useEffect(() => { onlinePlayersRef.current = onlinePlayers; }, [onlinePlayers]);
  useEffect(() => {
    if (moves.length === 0) gameSavedRef.current = false;
  }, [moves.length]);

  const persistFinishedGame = useCallback(
    (title: string, subtitle: string, finalMovesOverride?: string[]) => {
      if (gameSavedRef.current) {
        refreshUser();
        return;
      }

      const cfg = configRef.current;
      const finalMoves = finalMovesOverride ?? movesRef.current;
      if (!cfg || finalMoves.length === 0) {
        refreshUser();
        return;
      }

      const result: "attackers_win" | "defenders_win" | "draw" =
        title.includes("Attackers")
          ? "attackers_win"
          : title.includes("Defenders")
            ? "defenders_win"
            : "draw";
      const botElo = estimateBotElo(cfg.depth, cfg.noise);

      if (!userRef.current) {
        gameSavedRef.current = true;
        const op = onlinePlayersRef.current;
        const mySide = myOnlineSideRef.current;

        let guestSide: "attackers" | "defenders" = "attackers";
        let opponentName = "Player 2";
        let opponentElo = 1200;
        let affectsElo = false;
        let attackersName: string | undefined;
        let defendersName: string | undefined;
        let attackersElo: number | null | undefined;
        let defendersElo: number | null | undefined;

        if (cfg.mode === "human-vs-bot-def") {
          guestSide = "attackers";
          opponentName = `Bot (${botElo})`;
          opponentElo = botElo;
          affectsElo = true;
        } else if (cfg.mode === "human-vs-bot-att") {
          guestSide = "defenders";
          opponentName = `Bot (${botElo})`;
          opponentElo = botElo;
          affectsElo = true;
        } else if (cfg.mode === "online-random" && op && mySide) {
          guestSide = mySide;
          const opp = mySide === "attackers" ? op.defenders : op.attackers;
          opponentName = opp.username;
          opponentElo = opp.elo ?? 1200;
          affectsElo = true;
        } else if (cfg.mode === "bot-vs-bot") {
          attackersName = `Bot (${botElo})`;
          defendersName = `Bot (${botElo})`;
          attackersElo = botElo;
          defendersElo = botElo;
        } else if (cfg.mode === "human-vs-human") {
          attackersName = "Player 1";
          defendersName = "Player 2";
          attackersElo = null;
          defendersElo = null;
        }

        recordGuestGame({
          rules: cfg.rules,
          timeSec: cfg.timeSec,
          mode: cfg.mode,
          result,
          reason: subtitle,
          moves: finalMoves,
          pgn: moveNotationsRef.current.length ? moveNotationsRef.current.join(" ") : finalMoves.join(" "),
          opponentName,
          opponentElo,
          guestSide,
          affectsElo,
          attackersName,
          defendersName,
          attackersElo,
          defendersElo,
          customRules: cfg.customRules,
        });
      } else if (cfg.mode !== "online-random") {
        gameSavedRef.current = true;
        if (cfg.mode === "human-vs-bot-def" || cfg.mode === "human-vs-bot-att") {
          const isAtt = cfg.mode === "human-vs-bot-def";
          const myName = userRef.current.username;
          const myElo = userRef.current.elo ?? null;
          void saveGameRecord({
            rules: cfg.rules,
            time_sec: cfg.timeSec,
            is_rated: false,
            mode: "vs_bot",
            side: isAtt ? "attackers" : "defenders",
            opponent_name: `Bot (${botElo})`,
            opponent_elo: botElo,
            attackers_name: isAtt ? myName : `Bot (${botElo})`,
            defenders_name: isAtt ? `Bot (${botElo})` : myName,
            attackers_elo: isAtt ? myElo : botElo,
            defenders_elo: isAtt ? botElo : myElo,
            result,
            reason: subtitle,
            moves: finalMoves,
          }).catch(() => {
            addOfflineGame({
              rules: cfg.rules,
              moves: finalMoves,
              result,
              playerSide: isAtt ? "attackers" : "defenders",
              botDepth: cfg.depth ?? 1,
            });
          });
        } else if (cfg.mode === "human-vs-human") {
          void saveGameRecord({
            rules: cfg.rules,
            time_sec: cfg.timeSec,
            is_rated: false,
            mode: "local",
            attackers_name: "Player 1",
            defenders_name: "Player 2",
            attackers_elo: null,
            defenders_elo: null,
            result,
            reason: subtitle,
            moves: finalMoves,
          }).catch(() => {});
        } else if (cfg.mode === "bot-vs-bot") {
          void saveGameRecord({
            rules: cfg.rules,
            time_sec: cfg.timeSec,
            is_rated: false,
            mode: "bot_vs_bot",
            attackers_name: `Bot (${botElo})`,
            defenders_name: `Bot (${botElo})`,
            attackers_elo: botElo,
            defenders_elo: botElo,
            result,
            reason: subtitle,
            moves: finalMoves,
          }).catch(() => {}).finally(() => refreshUser());
        }
      }
    },
    [refreshUser]
  );

  return {
    configRef,
    movesRef,
    gameSavedRef: gameSavedRef as MutableRefObject<boolean>,
    persistFinishedGame,
  };
}
