import { useEffect, useState } from "react";
import type { Side } from "../types/game";

export function useGameClock(
  initialSeconds: number,
  activeSide: Side | null,
  running: boolean,
  onTimeout: (loser: Side) => void
) {
  const [attackersTime, setAttackersTime] = useState(initialSeconds);
  const [defendersTime, setDefendersTime] = useState(initialSeconds);

  const reset = (sec: number) => {
    setAttackersTime(sec);
    setDefendersTime(sec);
  };

  useEffect(() => {
    if (!running || initialSeconds <= 0 || !activeSide) return;
    const id = setInterval(() => {
      if (activeSide === "attackers") {
        setAttackersTime((t) => {
          if (t <= 1) {
            onTimeout("attackers");
            return 0;
          }
          return t - 1;
        });
      } else {
        setDefendersTime((t) => {
          if (t <= 1) {
            onTimeout("defenders");
            return 0;
          }
          return t - 1;
        });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [running, initialSeconds, activeSide, onTimeout]);

  return { attackersTime, defendersTime, reset };
}
