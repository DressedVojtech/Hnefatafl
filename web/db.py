import os
import smtplib
import sqlite3
from email.message import EmailMessage

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.environ.get("DB_PATH", os.path.join(BASE_DIR, "data", "hnefatafl.db"))


def set_db_path(path: str) -> None:
    global DB_PATH
    DB_PATH = path


def get_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                elo INTEGER NOT NULL DEFAULT 1200,
                wins INTEGER NOT NULL DEFAULT 0,
                losses INTEGER NOT NULL DEFAULT 0,
                draws INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                avatar_url TEXT
            )
            """
        )
        conn.execute(
            """
            """
        )
        try:
            conn.execute("ALTER TABLE users ADD COLUMN avatar_url TEXT")
        except Exception:
            pass
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_ratings (
                user_id INTEGER NOT NULL,
                time_sec INTEGER NOT NULL,
                elo INTEGER NOT NULL DEFAULT 1200,
                wins INTEGER NOT NULL DEFAULT 0,
                losses INTEGER NOT NULL DEFAULT 0,
                draws INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, time_sec),
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS elo_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                time_sec INTEGER NOT NULL,
                elo INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS friends (
                user_id INTEGER NOT NULL,
                friend_id INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id, friend_id),
                FOREIGN KEY (user_id) REFERENCES users(id),
                FOREIGN KEY (friend_id) REFERENCES users(id)
            )
            """
        )
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "email" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN email TEXT")
            conn.execute("DROP INDEX IF EXISTS idx_users_email")
        if "email_verified" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS pending_registrations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                email TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                token_hash TEXT UNIQUE NOT NULL,
                expires_at INTEGER NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS email_verifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                token_hash TEXT UNIQUE NOT NULL,
                expires_at INTEGER NOT NULL,
                used INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS password_resets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                token_hash TEXT UNIQUE NOT NULL,
                expires_at INTEGER NOT NULL,
                used INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS account_deletions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                token_hash TEXT UNIQUE NOT NULL,
                expires_at INTEGER NOT NULL,
                used INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            """
        )
        conn.commit()


def send_email(to_addr: str, subject: str, body: str) -> None:
    host = os.environ.get("SMTP_HOST", "")
    port = int(os.environ.get("SMTP_PORT", "587"))
    user = os.environ.get("SMTP_USER", "")
    password = os.environ.get("SMTP_PASS", "")
    from_addr = os.environ.get("SMTP_FROM", user or "noreply@hnefatafl.local")

    if not host:
        print(f"[EMAIL-DEV] To: {to_addr} | Subject: {subject}\n{body}", flush=True)
        return

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_addr
    msg["To"] = to_addr
    msg.set_content(body)

    with smtplib.SMTP(host, port, timeout=10) as smtp:
        smtp.starttls()
        if user and password:
            smtp.login(user, password)
        smtp.send_message(msg)


def _ensure_friends_status_column():
    with get_db() as conn:
        cols = [r[1] for r in conn.execute("PRAGMA table_info(friends)").fetchall()]
        if "status" not in cols:
            conn.execute("ALTER TABLE friends ADD COLUMN status TEXT NOT NULL DEFAULT 'accepted'")
            conn.commit()


init_db()
_ensure_friends_status_column()

RULE_VARIANTS = [
    "copenhagen",
    "fetlar",
    "edge_escape",
    "tawlbwrdd",
    "tablut",
    "ashton_tablut",
    "brandubh",
]


def _ensure_mode_rating_tables():
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_mode_ratings (
                user_id INTEGER NOT NULL,
                rules TEXT NOT NULL,
                time_sec INTEGER NOT NULL,
                elo INTEGER NOT NULL DEFAULT 1200,
                wins INTEGER NOT NULL DEFAULT 0,
                losses INTEGER NOT NULL DEFAULT 0,
                draws INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, rules, time_sec),
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS elo_mode_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                rules TEXT NOT NULL,
                time_sec INTEGER NOT NULL,
                elo INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            """
        )
        conn.commit()


def ensure_user_mode_ratings(user_id: int, rules: str = "copenhagen"):
    if rules not in RULE_VARIANTS:
        rules = "copenhagen"
    with get_db() as conn:
        for tc in [0, 180, 300, 600]:
            row = conn.execute(
                "SELECT elo FROM user_mode_ratings WHERE user_id = ? AND rules = ? AND time_sec = ?",
                (user_id, rules, tc),
            ).fetchone()
            if not row:
                conn.execute(
                    "INSERT INTO user_mode_ratings (user_id, rules, time_sec, elo) VALUES (?, ?, ?, 1200)",
                    (user_id, rules, tc),
                )
                conn.execute(
                    "INSERT INTO elo_mode_history (user_id, rules, time_sec, elo) VALUES (?, ?, ?, 1200)",
                    (user_id, rules, tc),
                )
        conn.commit()


_ensure_mode_rating_tables()


def ensure_user_ratings(user_id: int):
    with get_db() as conn:
        for tc in [0, 180, 300, 600]:
            row = conn.execute(
                "SELECT elo FROM user_ratings WHERE user_id = ? AND time_sec = ?",
                (user_id, tc),
            ).fetchone()
            if not row:
                conn.execute(
                    "INSERT INTO user_ratings (user_id, time_sec, elo) VALUES (?, ?, 1200)",
                    (user_id, tc),
                )
                conn.execute(
                    "INSERT INTO elo_history (user_id, time_sec, elo) VALUES (?, ?, 1200)",
                    (user_id, tc),
                )
        conn.commit()


def get_user_rating(user_id: int, time_sec: int) -> int:
    ensure_user_ratings(user_id)
    with get_db() as conn:
        row = conn.execute(
            "SELECT elo FROM user_ratings WHERE user_id = ? AND time_sec = ?",
            (user_id, time_sec),
        ).fetchone()
    return row["elo"] if row else 1200


def get_user_dict(user_id: int) -> dict | None:
    ensure_user_ratings(user_id)
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, username, elo, wins, losses, draws, created_at, avatar_url FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        if not row:
            return None
        ratings_rows = conn.execute(
            "SELECT time_sec, elo, wins, losses, draws FROM user_ratings WHERE user_id = ?",
            (user_id,),
        ).fetchall()
    d = dict(row)
    total_games = d["wins"] + d["losses"] + d["draws"]
    d["provisional"] = total_games < 10
    d["ratings"] = {}
    for r in ratings_rows:
        rd = dict(r)
        rd["provisional"] = (rd["wins"] + rd["losses"] + rd["draws"]) < 10
        d["ratings"][str(r["time_sec"])] = rd
    return d


def _get_k_factor(games_played: int) -> int:
    if games_played < 5:
        return 128
    if games_played < 10:
        return 64
    return 32


def update_elo(att_id: int | None, def_id: int | None, outcome: str, time_sec: int, rules: str = "copenhagen"):
    if not att_id or not def_id:
        return
    ensure_user_ratings(att_id)
    ensure_user_ratings(def_id)
    with get_db() as conn:
        att = conn.execute(
            "SELECT elo, wins, losses, draws FROM user_ratings WHERE user_id = ? AND time_sec = ?",
            (att_id, time_sec),
        ).fetchone()
        dfn = conn.execute(
            "SELECT elo, wins, losses, draws FROM user_ratings WHERE user_id = ? AND time_sec = ?",
            (def_id, time_sec),
        ).fetchone()
        if not att or not dfn:
            return

        r_a, r_d = att["elo"], dfn["elo"]
        e_a = 1.0 / (1.0 + 10.0 ** ((r_d - r_a) / 400.0))
        e_d = 1.0 - e_a

        if outcome == "attackers_win":
            s_a, s_d = 1.0, 0.0
            a_col, d_col = "wins", "losses"
        elif outcome == "defenders_win":
            s_a, s_d = 0.0, 1.0
            a_col, d_col = "losses", "wins"
        else:
            s_a, s_d = 0.5, 0.5
            a_col, d_col = "draws", "draws"

        k_a = _get_k_factor(att["wins"] + att["losses"] + att["draws"])
        k_d = _get_k_factor(dfn["wins"] + dfn["losses"] + dfn["draws"])
        new_a = max(100, round(r_a + k_a * (s_a - e_a)))
        new_d = max(100, round(r_d + k_d * (s_d - e_d)))

        conn.execute(
            f"UPDATE user_ratings SET elo = ?, {a_col} = {a_col} + 1 WHERE user_id = ? AND time_sec = ?",
            (new_a, att_id, time_sec),
        )
        conn.execute(
            f"UPDATE user_ratings SET elo = ?, {d_col} = {d_col} + 1 WHERE user_id = ? AND time_sec = ?",
            (new_d, def_id, time_sec),
        )
        conn.execute(f"UPDATE users SET elo = ?, {a_col} = {a_col} + 1 WHERE id = ?", (new_a, att_id))
        conn.execute(f"UPDATE users SET elo = ?, {d_col} = {d_col} + 1 WHERE id = ?", (new_d, def_id))

        conn.execute("INSERT INTO elo_history (user_id, time_sec, elo) VALUES (?, ?, ?)", (att_id, time_sec, new_a))
        conn.execute("INSERT INTO elo_history (user_id, time_sec, elo) VALUES (?, ?, ?)", (def_id, time_sec, new_d))
        conn.commit()

    # Zároveň aktualizovat rating a historii zvlášť pro daný herní mód (rules, time_sec)
    if rules in RULE_VARIANTS:
        ensure_user_mode_ratings(att_id, rules)
        ensure_user_mode_ratings(def_id, rules)
        with get_db() as conn:
            m_att = conn.execute(
                "SELECT elo, wins, losses, draws FROM user_mode_ratings WHERE user_id = ? AND rules = ? AND time_sec = ?",
                (att_id, rules, time_sec),
            ).fetchone()
            m_dfn = conn.execute(
                "SELECT elo, wins, losses, draws FROM user_mode_ratings WHERE user_id = ? AND rules = ? AND time_sec = ?",
                (def_id, rules, time_sec),
            ).fetchone()
            if m_att and m_dfn:
                mr_a, mr_d = m_att["elo"], m_dfn["elo"]
                me_a = 1.0 / (1.0 + 10.0 ** ((mr_d - mr_a) / 400.0))
                me_d = 1.0 - me_a
                mk_a = _get_k_factor(m_att["wins"] + m_att["losses"] + m_att["draws"])
                mk_d = _get_k_factor(m_dfn["wins"] + m_dfn["losses"] + m_dfn["draws"])
                mnew_a = max(100, round(mr_a + mk_a * (s_a - me_a)))
                mnew_d = max(100, round(mr_d + mk_d * (s_d - me_d)))
                conn.execute(
                    f"UPDATE user_mode_ratings SET elo = ?, {a_col} = {a_col} + 1 WHERE user_id = ? AND rules = ? AND time_sec = ?",
                    (mnew_a, att_id, rules, time_sec),
                )
                conn.execute(
                    f"UPDATE user_mode_ratings SET elo = ?, {d_col} = {d_col} + 1 WHERE user_id = ? AND rules = ? AND time_sec = ?",
                    (mnew_d, def_id, rules, time_sec),
                )
                conn.execute(
                    "INSERT INTO elo_mode_history (user_id, rules, time_sec, elo) VALUES (?, ?, ?, ?)",
                    (att_id, rules, time_sec, mnew_a),
                )
                conn.execute(
                    "INSERT INTO elo_mode_history (user_id, rules, time_sec, elo) VALUES (?, ?, ?, ?)",
                    (def_id, rules, time_sec, mnew_d),
                )
                conn.commit()


def ensure_puzzles_tables():
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS puzzles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                rules TEXT NOT NULL DEFAULT 'copenhagen',
                initial_moves TEXT NOT NULL DEFAULT '[]',
                solution_moves TEXT NOT NULL DEFAULT '[]',
                rating INTEGER NOT NULL DEFAULT 1200,
                theme TEXT NOT NULL DEFAULT 'tactics',
                title TEXT NOT NULL DEFAULT 'Puzzle',
                description TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS puzzle_attempts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                puzzle_id INTEGER NOT NULL,
                solved INTEGER NOT NULL DEFAULT 0,
                attempts INTEGER NOT NULL DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()


def ensure_puzzle_elo_column():
    with get_db() as conn:
        cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "puzzle_elo" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN puzzle_elo INTEGER NOT NULL DEFAULT 1200")
            conn.commit()
