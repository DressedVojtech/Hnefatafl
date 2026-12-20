import { useRef, useState } from "react";

export function useBoardArrows() {
  const [arrows, setArrows] = useState<string[]>([]);
  const dragStart = useRef<string | null>(null);

  const onSquareMouseDown = (sq: string, button: number) => {
    if (button === 2) dragStart.current = sq;
  };

  const onSquareMouseUp = (sq: string, button: number) => {
    if (button === 2 && dragStart.current) {
      if (dragStart.current === sq) {
        setArrows([]);
      } else {
        const key = `${dragStart.current}-${sq}`;
        setArrows((prev) =>
          prev.includes(key) ? prev.filter((a) => a !== key) : [...prev, key]
        );
      }
      dragStart.current = null;
    }
  };

  const clearArrows = () => setArrows([]);

  return { arrows, onSquareMouseDown, onSquareMouseUp, clearArrows };
}
