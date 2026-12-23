import json
from typing import Callable


def ensure_games_table(get_db: Callable) -> None:
    conn = get_db()
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS games (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                game_uid TEXT UNIQUE,
                user_id INTEGER,
                rules TEXT NOT NULL,
                time_sec INTEGER NOT NULL DEFAULT 0,
                is_rated INTEGER NOT NULL DEFAULT 0,
                mode TEXT NOT NULL,
                side TEXT,
                opponent_name TEXT,
                opponent_elo INTEGER,
                attackers_name TEXT,
                defenders_name TEXT,
                attackers_elo INTEGER,
                defenders_elo INTEGER,
                result TEXT NOT NULL,
                reason TEXT,
                moves_json TEXT NOT NULL,
                pgn TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()
    finally:
        conn.close()


def ensure_games_columns(get_db: Callable) -> None:
    ensure_games_table(get_db)
    conn = get_db()
    try:
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(games)").fetchall()}
        migrations = {
            "game_uid": "TEXT",
            "user_id": "INTEGER",
            "side": "TEXT",
            "opponent_name": "TEXT",
            "opponent_elo": "INTEGER",
            "attackers_name": "TEXT",
            "defenders_name": "TEXT",
            "attackers_elo": "INTEGER",
            "defenders_elo": "INTEGER",
            "moves_json": "TEXT",
            "pgn": "TEXT",
        }
        for col, col_type in migrations.items():
            if col not in cols:
                conn.execute(f"ALTER TABLE games ADD COLUMN {col} {col_type}")
        conn.commit()
    finally:
        conn.close()


def format_moves_pgn(
    moves_list: list[str],
    rules: str,
    att_name: str,
    def_name: str,
    result: str,
) -> str:
    headers = [
        f'[Event "Hnefatafl Match"]',
        f'[Rules "{rules}"]',
        f'[Attackers "{att_name}"]',
        f'[Defenders "{def_name}"]',
        f'[Result "{result}"]',
    ]
    body_parts: list[str] = []
    for i in range(0, len(moves_list), 2):
        turn_no = i // 2 + 1
        att_move = moves_list[i]
        def_move = moves_list[i + 1] if i + 1 < len(moves_list) else ""
        body_parts.append(f"{turn_no}. {att_move}" + (f" {def_move}" if def_move else ""))
    return "\n".join(headers) + "\n\n" + " ".join(body_parts)


def save_game_record(
    get_db: Callable,
    *,
    user_id: int | None,
    game_uid: str | None,
    rules: str,
    time_sec: int,
    is_rated: bool,
    mode: str,
    side: str | None,
    opponent_name: str | None,
    opponent_elo: int | None,
    attackers_name: str | None,
    defenders_name: str | None,
    attackers_elo: int | None,
    defenders_elo: int | None,
    result: str,
    reason: str | None,
    moves_list: list[str],
    pgn: str | None = None,
) -> str:
    ensure_games_columns(get_db)
    uid = game_uid or f"g-{__import__('uuid').uuid4().hex[:12]}"
    att_n = attackers_name or ("Attackers" if side != "attackers" else (opponent_name or "Player"))
    def_n = defenders_name or ("Defenders" if side != "defenders" else (opponent_name or "Player"))
    final_pgn = pgn or format_moves_pgn(moves_list, rules, att_n, def_n, result)

    conn = get_db()
    try:
        conn.execute(
            """
            INSERT OR IGNORE INTO games (
                game_uid, user_id, rules, time_sec, is_rated, mode, side,
                opponent_name, opponent_elo, attackers_name, defenders_name,
                attackers_elo, defenders_elo, result, reason, moves_json, pgn
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                uid,
                user_id,
                rules,
                int(time_sec),
                1 if is_rated else 0,
                mode,
                side,
                opponent_name,
                opponent_elo,
                att_n,
                def_n,
                attackers_elo,
                defenders_elo,
                result,
                reason,
                json.dumps(moves_list),
                final_pgn,
            ),
        )
        conn.commit()
    finally:
        conn.close()
    return uid
