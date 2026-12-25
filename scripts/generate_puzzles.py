#!/usr/bin/env python3
"""
Generátor unikátních multistep endgame puzzlů pro Hnefatafl (odzadu od výhry).
- Dohrává partie přes engine až do konce (attackers_win / defenders_win).
- Z konce partie vyřezává sekvence délky 1, 3, 5, 7, 9 půltahů (výhra v 1 až 5 tazích hráče).
- Hlídá deduplikaci přes kanonický D4 hash počáteční desky puzzlu.
"""
import argparse
import hashlib
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from web.db import get_db, ensure_puzzles_tables


def canonical_board_hash(board: list[list[str]]) -> str:
    n = len(board)
    if n == 0:
        return ""
    variants = []
    cur = board
    for _ in range(4):
        variants.append("".join("".join(row) for row in cur))
        variants.append("".join("".join(reversed(row)) for row in cur))
        cur = [[cur[n - 1 - c][r] for c in range(n)] for r in range(n)]
    return hashlib.sha1(min(variants).encode("utf-8")).hexdigest()


def ensure_puzzle_hash_column():
    ensure_puzzles_tables()
    with get_db() as conn:
        cols = {r[1] for r in conn.execute("PRAGMA table_info(puzzles)").fetchall()}
        if "board_hash" not in cols:
            conn.execute("ALTER TABLE puzzles ADD COLUMN board_hash TEXT")
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_puzzles_board_hash ON puzzles(board_hash)")
            conn.commit()


def _get_engine_api():
    from web.app import app
    return app.test_client()


def generate_puzzles(target_new: int = 100, rules: str = "copenhagen", max_ply: int = 70):
    ensure_puzzle_hash_column()
    client = _get_engine_api()

    with get_db() as conn:
        existing_hashes = {
            r[0]
            for r in conn.execute("SELECT board_hash FROM puzzles WHERE board_hash IS NOT NULL").fetchall()
        }

    added = 0
    games_played = 0
    max_games = max(target_new * 4, 80)

    # Počet půltahů od konce: 1 (win in 1), 3 (win in 2), 5 (win in 3), 7 (win in 4), 9 (win in 5)
    target_ply_lengths = [1, 3, 5, 7, 9]

    while added < target_new and games_played < max_games:
        games_played += 1
        moves: list[str] = []
        winner = None

        for ply in range(max_ply):
            res = client.post("/api/state", json={"rules": rules, "moves": moves})
            if res.status_code != 200:
                break
            st = res.get_json()
            result = st.get("result")
            if result in ("attackers_win", "defenders_win"):
                winner = result
                break
            if result not in (None, "ongoing", "in_progress"):
                break
            legal = st.get("legalMoves") or []
            if not legal:
                break

            # Většinu tahů hraje engine (realistická hra), občas náhodný tah pro pestrost pozic
            if ply >= 6 and random.random() < 0.72:
                an = client.post("/api/analyze", json={"rules": rules, "moves": moves, "depth": 2, "noise": 15})
                best_move = (an.get_json() or {}).get("bestMove") if an.status_code == 200 else None
                moves.append(best_move if best_move in legal else random.choice(legal))
            else:
                moves.append(random.choice(legal))

        if not winner or len(moves) < 8:
            continue

        # Z jedné dokončené partie vyřízni až několik délek řešení odzadu
        for ply_len in target_ply_lengths:
            if added >= target_new:
                break
            if len(moves) <= ply_len + 4:
                continue

            initial_moves = moves[:-ply_len]
            solution_moves = moves[-ply_len:]
            player_moves_to_win = (ply_len + 1) // 2

            st_res = client.post("/api/state", json={"rules": rules, "moves": initial_moves})
            if st_res.status_code != 200:
                continue
            st = st_res.get_json()
            b_hash = canonical_board_hash(st.get("board") or [])
            if not b_hash or b_hash in existing_hashes:
                continue

            side = st.get("sideToMove", "").title()
            title = f"Win in {player_moves_to_win} ({side})"
            theme = f"win_in_{player_moves_to_win}"
            rating = 1000 + player_moves_to_win * 120
            desc = (
                "Deliver the winning move immediately."
                if player_moves_to_win == 1
                else f"Find the forcing sequence to win in {player_moves_to_win} moves."
            )

            with get_db() as conn:
                try:
                    conn.execute(
                        """
                        INSERT INTO puzzles (rules, initial_moves, solution_moves, rating, theme, title, description, board_hash)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            rules,
                            json.dumps(initial_moves),
                            json.dumps(solution_moves),
                            rating,
                            theme,
                            title,
                            desc,
                            b_hash,
                        ),
                    )
                    conn.commit()
                    existing_hashes.add(b_hash)
                    added += 1
                except Exception:
                    pass

    print(f"Generated {added} new unique multistep puzzles across {games_played} completed games.")
    return added


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=100, help="Počet nových unikátních puzzlů")
    parser.add_argument("--rules", type=str, default="copenhagen")
    args = parser.parse_args()
    generate_puzzles(target_new=args.count, rules=args.rules)
