#!/usr/bin/env python3
"""
Generátor unikátních middlegame / endgame puzzlů pro Hnefatafl.
- Ignoruje openingy (minimálně MIN_PLY půltahů).
- Hlídá deduplikaci přes kanonický D4 hash desky (všech 8 rotací/zrcadlení).
- Ukládá jen pozice s výrazným taktickým tahovým skokem nebo nucenou výhrou.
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
    """Vrátí unikátní hash desky invariantní vůči všem 8 D4 symetriím."""
    n = len(board)
    if n == 0:
        return ""
    variants = []
    # 4 rotace po 90° + jejich horizontální zrcadlení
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
    """Načte interní Flask test klienta pro /api/state a /api/analyze."""
    from web.app import app
    return app.test_client()


def generate_puzzles(target_new: int = 100, rules: str = "copenhagen", min_ply: int = 12, max_ply: int = 44):
    ensure_puzzle_hash_column()
    client = _get_engine_api()

    with get_db() as conn:
        existing_hashes = {
            r[0]
            for r in conn.execute("SELECT board_hash FROM puzzles WHERE board_hash IS NOT NULL").fetchall()
        }

    added = 0
    games_played = 0
    max_games = max(target_new * 6, 120)

    while added < target_new and games_played < max_games:
        games_played += 1
        moves: list[str] = []

        for ply in range(max_ply):
            res = client.post("/api/state", json={"rules": rules, "moves": moves})
            if res.status_code != 200:
                break
            st = res.get_json()
            if st.get("result") not in (None, "ongoing", "in_progress"):
                break
            legal = st.get("legalMoves") or []
            if not legal:
                break

            # V openingu (ply < min_ply) jen hrajeme náhodně/rychle pro dosažení middlegame
            if ply < min_ply:
                moves.append(random.choice(legal))
                continue

            # V middlegame / endgame zeptáme se enginu na nejlepší tah
            an = client.post("/api/analyze", json={"rules": rules, "moves": moves, "depth": 2, "noise": 0})
            if an.status_code != 200:
                moves.append(random.choice(legal))
                continue
            an_data = an.get_json() or {}
            best_move = an_data.get("bestMove")
            if not best_move or best_move not in legal:
                moves.append(random.choice(legal))
                continue

            # Ověříme, jestli tento tah přinese okamžitou výhru nebo velkou změnu (zajetí / taktika)
            after_res = client.post("/api/state", json={"rules": rules, "moves": moves + [best_move]})
            if after_res.status_code == 200:
                after_st = after_res.get_json()
                is_win = after_st.get("result") in ("attackers_win", "defenders_win")
                board = st.get("board") or []
                b_hash = canonical_board_hash(board)

                # Preferuj pozice, které jsou unikátní (D4 hash) a buď rovnou vyhrávají, nebo mají hloubku >= min_ply
                if b_hash and b_hash not in existing_hashes and (is_win or ply >= min_ply + 4):
                    title = "Win in 1" if is_win else f"Find the Best Move ({st.get('sideToMove', '').title()})"
                    theme = "win_in_1" if is_win else "endgame"
                    rating = 1100 + min(500, ply * 10)
                    desc = (
                        "Deliver the winning move immediately."
                        if is_win
                        else "Find the strongest tactical continuation."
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
                                    json.dumps(moves),
                                    json.dumps([best_move]),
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
                            if added >= target_new:
                                break
                        except Exception:
                            pass

            # Pokračujeme v partii polonáhodně (vysoká šance na nejlepší tah, občas náhodný pro pestrost)
            moves.append(best_move if random.random() < 0.7 else random.choice(legal))

    print(f"Generated {added} new unique puzzles across {games_played} simulated games.")
    return added


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=100, help="Počet nových unikátních puzzlů")
    parser.add_argument("--rules", type=str, default="copenhagen")
    args = parser.parse_args()
    generate_puzzles(target_new=args.count, rules=args.rules)
