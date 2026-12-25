#!/usr/bin/env python3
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


def generate_puzzles(target_new: int = 100, rules: str = "copenhagen", max_ply: int = 50):
    ensure_puzzle_hash_column()
    from web.app import app
    client = app.test_client()

    with get_db() as conn:
        existing_hashes = {
            r[0]
            for r in conn.execute("SELECT board_hash FROM puzzles WHERE board_hash IS NOT NULL").fetchall()
        }

    added = 0
    games_played = 0
    max_games = max(target_new * 3, 60)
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

            # depth=1 je ~10x rychlejší než depth=2
            if ply >= 4 and random.random() < 0.8:
                an = client.post("/api/analyze", json={"rules": rules, "moves": moves, "depth": 1, "noise": 20})
                best_move = (an.get_json() or {}).get("bestMove") if an.status_code == 200 else None
                moves.append(best_move if best_move in legal else random.choice(legal))
            else:
                moves.append(random.choice(legal))

        if not winner or len(moves) < 8:
            print(f"[game {games_played}] no win in {len(moves)} plies (added: {added}/{target_new})", flush=True)
            continue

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
                        (rules, json.dumps(initial_moves), json.dumps(solution_moves), rating, theme, title, desc, b_hash),
                    )
                    conn.commit()
                    existing_hashes.add(b_hash)
                    added += 1
                except Exception:
                    pass

        print(f"[game {games_played}] WIN ({winner}) in {len(moves)} plies -> total added: {added}/{target_new}", flush=True)

    print(f"Done! Generated {added} new unique multistep puzzles across {games_played} games.", flush=True)
    return added


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=100)
    parser.add_argument("--rules", type=str, default="copenhagen")
    args = parser.parse_args()
    generate_puzzles(target_new=args.count, rules=args.rules)
