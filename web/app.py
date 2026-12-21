import os
import hashlib
import random
import secrets
import smtplib
import time
from email.message import EmailMessage
import sqlite3
import subprocess
import uuid
from flask import Flask, jsonify, request, send_from_directory, session
from flask_socketio import SocketIO, emit, join_room, leave_room
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__, static_folder="static", static_url_path="")
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "hnefatafl-dev-secret-change-me")
socketio = SocketIO(app, cors_allowed_origins="*")

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENGINE_PATH = os.path.join(BASE_DIR, "build", "hnefatafl_engine")
DB_PATH = os.environ.get("DB_PATH", os.path.join(BASE_DIR, "data", "hnefatafl.db"))

TIME_CONTROLS = [0, 180, 300, 600]  # Unlimited, 3m, 5m, 10m

waiting_queue: dict[tuple[str, bool, int], list[dict]] = {}
games: dict[str, dict] = {}
friend_invites: dict[str, dict] = {}
sid_to_room: dict[str, str] = {}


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
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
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
        for tc in TIME_CONTROLS:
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
        for tc in TIME_CONTROLS:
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
            "SELECT id, username, elo, wins, losses, draws, created_at FROM users WHERE id = ?",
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


def build_rules_command(rules: str, custom_rules: dict | None = None) -> str:
    if rules != "custom" or not custom_rules:
        return f"rules {rules}"
    board_size = int(custom_rules.get("boardSize", 11))
    escape = 1 if custom_rules.get("kingCanEscapeToCorners", True) else 0
    four_side = 1 if custom_rules.get("fourSideKingCapture", True) else 0
    king_assist = 1 if custom_rules.get("kingCanAssistCapture", True) else 0
    hostile_throne = 1 if custom_rules.get("hostileThrone", True) else 0
    throne_king = 1 if custom_rules.get("throneHostileToKing", True) else 0
    shield_wall = 1 if custom_rules.get("shieldWallCaptures", False) else 0
    exit_fort = 1 if custom_rules.get("exitFortWins", False) else 0
    return (
        f"rules custom {board_size} {escape} {four_side} {king_assist} "
        f"{hostile_throne} {throne_king} {shield_wall} {exit_fort}"
    )


def run_engine_commands(commands: list[str], timeout: int = 120) -> str:
    if not os.path.exists(ENGINE_PATH):
        raise FileNotFoundError(f"Engine binary not found at {ENGINE_PATH}")
    input_data = "\n".join(commands + ["quit"]) + "\n"
    proc = subprocess.run(
        [ENGINE_PATH],
        input=input_data,
        text=True,
        capture_output=True,
        check=True,
        timeout=timeout,
    )
    return proc.stdout


def parse_single_block(lines: list[str]) -> dict:
    board_rows = []
    side_to_move = "attackers"
    legal_moves = []
    eval_score = 0
    best_move = None
    pv = []
    nodes = 0
    time_ms = 0
    result = "ongoing"

    for line in lines:
        line = line.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) in (8, 10, 12) and parts[0].isdigit():
            board_rows.append(parts[1:])
        elif line.startswith("Side to move:"):
            side_to_move = "attackers" if "Attackers" in line else "defenders"
        elif line.startswith("moves ("):
            if ":" in line:
                move_part = line.split(":", 1)[1].strip()
                if move_part:
                    legal_moves = move_part.split()
        elif line.startswith("eval "):
            try:
                raw_score = int(line.split()[1])
                eval_score = raw_score if side_to_move == "defenders" else -raw_score
            except (IndexError, ValueError):
                pass
        elif line.startswith("info "):
            if "result attackers_win" in line:
                result = "attackers_win"
            elif "result defenders_win" in line:
                result = "defenders_win"
            elif "result draw" in line:
                result = "draw"
            elif "game over" in line and result == "ongoing":
                result = "gameover"
            else:
                tokens = line.split()
                for i, tok in enumerate(tokens):
                    if tok == "score" and i + 1 < len(tokens):
                        raw_s = int(tokens[i + 1])
                        eval_score = raw_s if side_to_move == "defenders" else -raw_s
                    elif tok == "nodes" and i + 1 < len(tokens):
                        nodes = int(tokens[i + 1])
                    elif tok == "time" and i + 1 < len(tokens):
                        time_ms = int(tokens[i + 1])
                    elif tok == "pv":
                        pv = tokens[i + 1 :]
                        break
        elif line.startswith("bestmove "):
            bm = line.split()[1]
            if bm != "none":
                best_move = bm

    return {
        "board": board_rows,
        "sideToMove": side_to_move,
        "legalMoves": legal_moves,
        "evalScore": eval_score,
        "bestMove": (
            _weaken_bot_move_choice(
                int(rules.get("bot_elo", 1200)) if isinstance(rules, dict) and rules.get("bot_elo") is not None else 1200,
                best_move,
                [best_move] if best_move else [],
            )
            if _weaken_bot_move_choice is not None and isinstance(rules, dict) and rules.get("bot_elo") is not None and int(rules.get("bot_elo", 1200)) <= 500
            else best_move
        ),
        "pv": pv,
        "nodes": nodes,
        "timeMs": time_ms,
        "result": result,
    }


# --- BOT_WEAKENER_HOOK ---
try:
    from web.bot_weakener import weaken_bot_move_choice as _weaken_bot_move_choice
except Exception:
    try:
        from bot_weakener import weaken_bot_move_choice as _weaken_bot_move_choice
    except Exception:
        _weaken_bot_move_choice = None

def parse_engine_state(
    moves: list[str],
    rules: str = "copenhagen",
    custom_rules: dict | None = None,
    depth: int | None = None,
) -> dict:
    commands = [build_rules_command(rules, custom_rules)]
    pos_cmd = "position startpos"
    if moves:
        pos_cmd += " moves " + " ".join(moves)
    commands.extend([pos_cmd, "d", "moves", "eval"])
    if depth is not None:
        commands.append(f"go depth {depth}")
    output = run_engine_commands(commands)
    return parse_single_block(output.strip().splitlines())


# --- AUTH & PROFILE API ---

@app.route("/api/auth/me", methods=["GET"])
def auth_me():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"user": None})
    return jsonify({"user": get_user_dict(uid)})


@app.route("/api/auth/register", methods=["POST"])
def auth_register():
    data = request.get_json(force=True) or {}
    username = (data.get("username") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    if len(username) < 3 or len(username) > 24:
        return jsonify({"error": "Username must be 3–24 characters."}), 400
    if not email or "@" not in email or "." not in email:
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(password) < 4:
        return jsonify({"error": "Password must be at least 4 characters."}), 400

    with get_db() as conn:
        exists = conn.execute(
            "SELECT 1 FROM users WHERE username = ?",
            (username,),
        ).fetchone()
        if exists:
            return jsonify({"error": "Username is already taken."}), 409

        pw_hash = generate_password_hash(password)
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        expires_at = int(time.time()) + 86400  # 24 hodin

        conn.execute(
            "DELETE FROM pending_registrations WHERE username = ?",
            (username,),
        )
        conn.execute(
            "INSERT INTO pending_registrations (username, email, password_hash, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)",
            (username, email, pw_hash, token_hash, expires_at),
        )
        conn.commit()

    app_url = os.environ.get("APP_URL", request.host_url.rstrip("/"))
    verify_link = f"{app_url}/?verify={raw_token}"
    try:
        send_email(
            email,
            "Hnefatafl - Verify your email",
            f"Hi {username},\n\nClick the link below to verify your email and finish creating your account (valid for 24 hours):\n{verify_link}\n",
        )
    except Exception as e:
        print(f"[EMAIL-ERR] {e}", flush=True)

    session["pending_username"] = username
    session["pending_token_hash"] = token_hash
    return jsonify({"ok": True, "pending": True, "message": "Check your email and click the verification link to create your account."}), 200




@app.route("/api/auth/check-pending", methods=["GET"])
def auth_check_pending():
    pending_username = session.get("pending_username")
    pending_hash = session.get("pending_token_hash")
    if not pending_username or not pending_hash:
        return jsonify({"verified": False})

    with get_db() as conn:
        still_pending = conn.execute(
            "SELECT 1 FROM pending_registrations WHERE token_hash = ?",
            (pending_hash,),
        ).fetchone()
        if still_pending:
            return jsonify({"verified": False})

        user = conn.execute(
            "SELECT id, username FROM users WHERE username = ? AND email_verified = 1",
            (pending_username,),
        ).fetchone()

    if not user:
        return jsonify({"verified": False})

    session.pop("pending_username", None)
    session.pop("pending_token_hash", None)
    session["user_id"] = user["id"]
    session["username"] = user["username"]
    return jsonify({"verified": True, "user": get_user_dict(user["id"])})


@app.route("/api/auth/verify-email", methods=["POST"])
def auth_verify_email():
    data = request.get_json(force=True) or {}
    raw_token = (data.get("token") or "").strip()
    if not raw_token:
        return jsonify({"error": "Missing verification token."}), 400
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    now = int(time.time())
    with get_db() as conn:
        pending = conn.execute(
            "SELECT * FROM pending_registrations WHERE token_hash = ?",
            (token_hash,),
        ).fetchone()
        if not pending or pending["expires_at"] < now:
            return jsonify({"error": "Verification link is invalid or expired."}), 400

        try:
            cur = conn.execute(
                "INSERT INTO users (username, email, password_hash, email_verified) VALUES (?, ?, ?, 1)",
                (pending["username"], pending["email"], pending["password_hash"]),
            )
            user_id = cur.lastrowid
        except sqlite3.IntegrityError:
            conn.execute("DELETE FROM pending_registrations WHERE id = ?", (pending["id"],))
            conn.commit()
            return jsonify({"error": "Username was already registered."}), 409

        conn.execute("DELETE FROM pending_registrations WHERE id = ?", (pending["id"],))
        conn.commit()

    session["user_id"] = user_id
    session["username"] = pending["username"]
    return jsonify({"ok": True, "user": get_user_dict(user_id)})


@app.route("/api/auth/login", methods=["POST"])
def auth_login():
    data = request.get_json(force=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, username, password_hash FROM users WHERE username = ?",
            (username,),
        ).fetchone()
    if not row or not check_password_hash(row["password_hash"], password):
        return jsonify({"error": "Invalid username or password."}), 401
    session["user_id"] = row["id"]
    session["username"] = row["username"]
    return jsonify({"user": get_user_dict(row["id"])})


@app.route("/api/auth/logout", methods=["POST"])
def auth_logout():
    session.clear()
    return jsonify({"ok": True})


@app.route("/api/profile/history", methods=["GET"])
def profile_history():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    rules = (request.args.get("rules") or "copenhagen").strip()
    if rules not in RULE_VARIANTS:
        rules = "copenhagen"
    ensure_user_mode_ratings(uid, rules)
    with get_db() as conn:
        rows = conn.execute(
            "SELECT time_sec, elo, created_at FROM elo_mode_history WHERE user_id = ? AND rules = ? ORDER BY id ASC",
            (uid, rules),
        ).fetchall()
    history: dict[str, list[dict]] = {str(tc): [] for tc in TIME_CONTROLS}
    for r in rows:
        history.setdefault(str(r["time_sec"]), []).append(
            {"elo": r["elo"], "createdAt": r["created_at"]}
        )
    return jsonify({"history": history})


@app.route("/api/profile/password", methods=["POST"])
def profile_change_password():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    data = request.get_json(force=True) or {}
    old_pw = data.get("oldPassword") or ""
    new_pw = data.get("newPassword") or ""
    if len(new_pw) < 4:
        return jsonify({"error": "New password must be at least 4 characters."}), 400

    reset_token = None
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, username, email, password_hash FROM users WHERE id = ?",
            (uid,),
        ).fetchone()
        if not row or not check_password_hash(row["password_hash"], old_pw):
            return jsonify({"error": "Current password is incorrect."}), 401
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (generate_password_hash(new_pw), uid),
        )
        email = (row["email"] or "").strip()
        username = row["username"]
        if email:
            reset_token = secrets.token_urlsafe(32)
            token_hash = hashlib.sha256(reset_token.encode()).hexdigest()
            expires_at = int(time.time()) + 86400
            conn.execute(
                "INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)",
                (uid, token_hash, expires_at),
            )
        conn.commit()

    email_sent = False
    if reset_token:
        app_url = os.environ.get("APP_URL", request.host_url.rstrip("/")).rstrip("/")
        reset_link = f"{app_url}/?reset={reset_token}"
        body = (
            f"Hi {username},\n\n"
            "The password for your Hnefatafl account was just changed.\n\n"
            "If this was you, you can ignore this email.\n"
            "If you did NOT make this change, use the link below (valid for 24 hours) "
            "to regain access and set a new password:\n"
            f"{reset_link}\n"
        )
        try:
            send_email(email, "Hnefatafl - Your password was changed", body)
            email_sent = True
        except Exception as exc:
            print(f"[EMAIL-ERROR] password change alert failed for {username}: {exc}", flush=True)

    return jsonify({"ok": True, "emailSent": email_sent})


@app.route("/api/profile/delete-request", methods=["POST"])
def profile_delete_request():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    data = request.get_json(force=True) or {}
    password = data.get("password") or ""

    with get_db() as conn:
        row = conn.execute(
            "SELECT id, username, email, password_hash FROM users WHERE id = ?",
            (uid,),
        ).fetchone()
        if not row or not check_password_hash(row["password_hash"], password):
            return jsonify({"error": "Password is incorrect."}), 401
        email = (row["email"] or "").strip()
        if not email:
            return jsonify({"error": "No email address is linked to this account."}), 400
        username = row["username"]
        conn.execute(
            "UPDATE account_deletions SET used = 1 WHERE user_id = ? AND used = 0",
            (uid,),
        )
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        expires_at = int(time.time()) + 3600
        conn.execute(
            "INSERT INTO account_deletions (user_id, token_hash, expires_at) VALUES (?, ?, ?)",
            (uid, token_hash, expires_at),
        )
        conn.commit()

    app_url = os.environ.get("APP_URL", request.host_url.rstrip("/")).rstrip("/")
    confirm_link = f"{app_url}/?delete_account={raw_token}"
    body = (
        f"Hi {username},\n\n"
        "We received a request to permanently delete your Hnefatafl account.\n"
        "Your played games will remain visible to opponents as 'Deleted user', "
        "while your profile, ratings, and friends list will be permanently removed.\n\n"
        "Click the link below to confirm (valid for 1 hour):\n"
        f"{confirm_link}\n\n"
        "If you did not request this, you can safely ignore this email."
    )
    try:
        send_email(email, "Hnefatafl - Confirm account deletion", body)
    except Exception as exc:
        with get_db() as conn:
            conn.execute("DELETE FROM account_deletions WHERE token_hash = ?", (token_hash,))
            conn.commit()
        print(f"[EMAIL-ERROR] delete request failed for {username}: {exc}", flush=True)
        return jsonify({"error": "Failed to send confirmation email."}), 500

    return jsonify({
        "ok": True,
        "message": "Confirmation email sent. Check your inbox to complete deletion.",
    })


@app.route("/api/auth/delete-account/check", methods=["GET"])
def auth_delete_account_check():
    raw_token = (request.args.get("token") or "").strip()
    if not raw_token:
        return jsonify({"error": "Missing token."}), 400
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    now = int(time.time())
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT d.expires_at, d.used, u.username
            FROM account_deletions d
            JOIN users u ON u.id = d.user_id
            WHERE d.token_hash = ?
            """,
            (token_hash,),
        ).fetchone()
    if not row or row["used"] or row["expires_at"] < now:
        return jsonify({"error": "Deletion link is invalid or expired."}), 400
    return jsonify({"ok": True, "username": row["username"]})


@app.route("/api/auth/delete-account", methods=["POST"])
def auth_delete_account():
    data = request.get_json(force=True) or {}
    raw_token = (data.get("token") or "").strip()
    if not raw_token:
        return jsonify({"error": "Missing token."}), 400
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    now = int(time.time())

    with get_db() as conn:
        row = conn.execute(
            """
            SELECT d.id, d.user_id, d.expires_at, d.used, u.username
            FROM account_deletions d
            JOIN users u ON u.id = d.user_id
            WHERE d.token_hash = ?
            """,
            (token_hash,),
        ).fetchone()
        if not row or row["used"] or row["expires_at"] < now:
            return jsonify({"error": "Deletion link is invalid or expired."}), 400
        uid = row["user_id"]
        username = row["username"]
        conn.execute("UPDATE account_deletions SET used = 1 WHERE id = ?", (row["id"],))
        conn.execute("UPDATE games SET owner_id = NULL WHERE owner_id = ?", (uid,))
        conn.execute(
            "UPDATE games SET attackers_id = NULL, attackers_name = 'Deleted user' WHERE attackers_id = ?",
            (uid,),
        )
        conn.execute(
            "UPDATE games SET defenders_id = NULL, defenders_name = 'Deleted user' WHERE defenders_id = ?",
            (uid,),
        )
        for table in (
            "user_ratings",
            "elo_history",
            "user_mode_ratings",
            "elo_mode_history",
            "email_verifications",
            "password_resets",
            "account_deletions",
        ):
            conn.execute(f"DELETE FROM {table} WHERE user_id = ?", (uid,))
        conn.execute("DELETE FROM friends WHERE user_id = ? OR friend_id = ?", (uid, uid))
        conn.execute("DELETE FROM users WHERE id = ?", (uid,))
        conn.commit()

    if session.get("user_id") == uid:
        session.clear()
    return jsonify({"ok": True, "username": username, "message": "Account permanently deleted."})


@app.route("/api/friends", methods=["GET"])
def friends_list():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    with get_db() as conn:
        accepted = conn.execute(
            """
            SELECT u.id, u.username, u.elo, u.wins, u.losses, u.draws
            FROM friends f
            JOIN users u ON u.id = f.friend_id
            WHERE f.user_id = ? AND f.status = 'accepted'
            ORDER BY u.username ASC
            """,
            (uid,),
        ).fetchall()
        incoming = conn.execute(
            """
            SELECT u.id, u.username, u.elo, u.wins, u.losses, u.draws
            FROM friends f
            JOIN users u ON u.id = f.user_id
            WHERE f.friend_id = ? AND f.status = 'pending'
            ORDER BY u.username ASC
            """,
            (uid,),
        ).fetchall()
        outgoing = conn.execute(
            """
            SELECT u.id, u.username, u.elo, u.wins, u.losses, u.draws
            FROM friends f
            JOIN users u ON u.id = f.friend_id
            WHERE f.user_id = ? AND f.status = 'pending'
            ORDER BY u.username ASC
            """,
            (uid,),
        ).fetchall()
    return jsonify({
        "friends": [dict(r) for r in accepted],
        "incoming": [dict(r) for r in incoming],
        "outgoing": [dict(r) for r in outgoing],
    })


@app.route("/api/friends/add", methods=["POST"])
def friends_add():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    data = request.get_json(force=True) or {}
    username = (data.get("username") or "").strip()
    with get_db() as conn:
        target = conn.execute("SELECT id, username FROM users WHERE username = ?", (username,)).fetchone()
        if not target:
            return jsonify({"error": "User not found."}), 404
        if target["id"] == uid:
            return jsonify({"error": "You cannot add yourself."}), 400
        if target["id"] == uid:
            return jsonify({"error": "You cannot add yourself."}), 400
        existing = conn.execute(
            "SELECT status FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)",
            (uid, target["id"], target["id"], uid),
        ).fetchone()
        if existing and existing["status"] == "accepted":
            return jsonify({"error": "Already friends."}), 409
        # Pokud nám druhá strana už poslala žádost, rovnou přijmout obě strany
        reverse = conn.execute(
            "SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ? AND status = 'pending'",
            (target["id"], uid),
        ).fetchone()
        if reverse:
            conn.execute("UPDATE friends SET status = 'accepted' WHERE user_id = ? AND friend_id = ?", (target["id"], uid))
            conn.execute("INSERT OR REPLACE INTO friends (user_id, friend_id, status) VALUES (?, ?, 'accepted')", (uid, target["id"]))
        else:
            conn.execute("INSERT OR IGNORE INTO friends (user_id, friend_id, status) VALUES (?, ?, 'pending')", (uid, target["id"]))
        conn.commit()
    return jsonify({"ok": True})


@app.route("/api/friends/respond", methods=["POST"])
def friends_respond():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    data = request.get_json(force=True) or {}
    from_id = data.get("friendId")
    accept = bool(data.get("accept", False))
    with get_db() as conn:
        if accept:
            cur = conn.execute(
                "UPDATE friends SET status = 'accepted' WHERE user_id = ? AND friend_id = ? AND status = 'pending'",
                (from_id, uid),
            )
            if cur.rowcount == 0:
                return jsonify({"error": "Friend request not found."}), 404
            conn.execute(
                "INSERT OR REPLACE INTO friends (user_id, friend_id, status) VALUES (?, ?, 'accepted')",
                (uid, from_id),
            )
        else:
            conn.execute(
                "DELETE FROM friends WHERE user_id = ? AND friend_id = ? AND status = 'pending'",
                (from_id, uid),
            )
        conn.commit()
    return jsonify({"ok": True})


@app.route("/api/friends/remove", methods=["POST"])
def friends_remove():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    data = request.get_json(force=True) or {}
    friend_id = data.get("friendId")
    with get_db() as conn:
        conn.execute("DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)", (uid, friend_id, friend_id, uid))
        conn.commit()
    return jsonify({"ok": True})




@app.route("/api/auth/forgot-password", methods=["POST"])
def auth_forgot_password():
    data = request.get_json(force=True) or {}
    email = (data.get("email") or "").strip().lower()
    if not email:
        return jsonify({"error": "Please enter your email address."}), 400

    with get_db() as conn:
        users = conn.execute("SELECT id, username, email FROM users WHERE lower(email) = ?", (email,)).fetchall()

    # Vždy vracíme OK, aby nešlo zjišťovat, které e-maily jsou v DB
    if users:
        app_url = os.environ.get("APP_URL", request.host_url.rstrip("/"))
        lines = ["Here are the password reset links for accounts using this email (valid for 15 minutes):\n"]
        with get_db() as conn:
            for user in users:
                raw_token = secrets.token_urlsafe(32)
                token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
                expires_at = int(time.time()) + 900
                conn.execute(
                    "INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)",
                    (user["id"], token_hash, expires_at),
                )
                lines.append(f"- {user['username']}: {app_url}/?reset={raw_token}")
            conn.commit()
        lines.append("\nIf you didn't request this, you can ignore this email.")
        send_email(email, "Hnefatafl - Password Reset", "\n".join(lines))

    return jsonify({"ok": True, "message": "If that email is registered, a reset link has been sent."})


@app.route("/api/auth/reset-password", methods=["POST"])
def auth_reset_password():
    data = request.get_json(force=True) or {}
    raw_token = (data.get("token") or "").strip()
    new_pw = data.get("newPassword") or ""
    if not raw_token or len(new_pw) < 4:
        return jsonify({"error": "Invalid token or password too short (min 4 chars)."}), 400

    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    now = int(time.time())

    with get_db() as conn:
        row = conn.execute(
            "SELECT id, user_id, expires_at, used FROM password_resets WHERE token_hash = ?",
            (token_hash,),
        ).fetchone()
        if not row or row["used"] or row["expires_at"] < now:
            return jsonify({"error": "Reset link is invalid or expired."}), 400

        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (generate_password_hash(new_pw), row["user_id"]),
        )
        conn.execute("UPDATE password_resets SET used = 1 WHERE id = ?", (row["id"],))
        conn.commit()

    return jsonify({"ok": True})


@app.route("/api/profile/email", methods=["POST"])
def profile_set_email():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    data = request.get_json(force=True) or {}
    email = (data.get("email") or "").strip().lower()
    if "@" not in email or "." not in email:
        return jsonify({"error": "Please enter a valid email."}), 400
    try:
        with get_db() as conn:
            conn.execute("UPDATE users SET email = ? WHERE id = ?", (email, uid))
            conn.commit()
    except sqlite3.IntegrityError:
        return jsonify({"error": "Email is already in use."}), 409
    return jsonify({"ok": True, "email": email})


# --- REST API ---

@app.route("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.route("/api/state", methods=["POST"])
def api_state():
    data = request.get_json(force=True) or {}
    moves = data.get("moves", [])
    rules = data.get("rules", "copenhagen")
    custom_rules = data.get("customRules")
    try:
        return jsonify(parse_engine_state(moves, rules=rules, custom_rules=custom_rules, depth=3))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/analyze", methods=["POST"])
def api_analyze():
    data = request.get_json(force=True) or {}
    moves = data.get("moves", [])
    rules = data.get("rules", "copenhagen")
    custom_rules = data.get("customRules")
    depth = max(1, min(6, int(data.get("depth", 4))))
    try:
        return jsonify(parse_engine_state(moves, rules=rules, custom_rules=custom_rules, depth=depth))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/review", methods=["POST"])
def api_review():
    data = request.get_json(force=True) or {}
    moves = data.get("moves", [])
    rules = data.get("rules", "copenhagen")
    custom_rules = data.get("customRules")
    depth = max(1, min(6, int(data.get("depth", 4))))
    marker = "===POS_SPLIT==="
    sep_cmds = [build_rules_command(rules, custom_rules)]
    for ply in range(len(moves) + 1):
        prefix = moves[:ply]
        pos_cmd = "position startpos"
        if prefix:
            pos_cmd += " moves " + " ".join(prefix)
        sep_cmds.extend([marker, pos_cmd, "d", "eval", f"go depth {depth}"])
    try:
        output = run_engine_commands(sep_cmds, timeout=180)
        chunks = output.split(f"error unknown command: {marker}")
        positions = [parse_single_block(chunk.strip().splitlines()) for chunk in chunks[1:]]
        return jsonify({"positions": positions, "depth": depth, "rules": rules})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# --- WEBSOCKET ONLINE MATCHMAKING ---

def remove_from_queues(sid: str):
    for key in list(waiting_queue.keys()):
        waiting_queue[key] = [p for p in waiting_queue[key] if p["sid"] != sid]
        if not waiting_queue[key]:
            del waiting_queue[key]


def start_online_game(att: dict, dfn: dict, rules: str, is_rated: bool, time_sec: int):
    room_id = str(uuid.uuid4())[:8]
    initial_state = parse_engine_state([], rules=rules, depth=None)
    games[room_id] = {
        "room_id": room_id,
        "rules": rules,
        "rated": is_rated,
        "time_sec": time_sec,
        "moves": [],
        "attackers": att,
        "defenders": dfn,
        "state": initial_state,
        "finished": False,
        "takeback_from": None,
        "rematch_from": None,
    }
    sid_to_room[att["sid"]] = room_id
    sid_to_room[dfn["sid"]] = room_id
    join_room(room_id, sid=att["sid"])
    join_room(room_id, sid=dfn["sid"])
    players_payload = {
        "attackers": {"username": att["username"], "elo": att["elo"]},
        "defenders": {"username": dfn["username"], "elo": dfn["elo"]},
    }
    for p_obj, side_name in ((att, "attackers"), (dfn, "defenders")):
        socketio.emit("match_found", {
            "roomId": room_id,
            "rules": rules,
            "rated": is_rated,
            "timeSec": time_sec,
            "side": side_name,
            "players": players_payload,
            "state": initial_state,
            "moves": [],
        }, to=p_obj["sid"])


@socketio.on("find_match")
def on_find_match(data):
    sid = request.sid
    data = data or {}
    rules = data.get("rules", "copenhagen")
    is_rated = bool(data.get("rated", False))
    time_sec = int(data.get("timeSec", 300))
    if time_sec not in TIME_CONTROLS:
        time_sec = 300
    if rules == "custom":
        emit("match_error", {"error": "Custom rules are not supported in random matchmaking."})
        return
    uid = session.get("user_id")
    user = get_user_dict(uid) if uid else None
    if is_rated and not user:
        emit("match_error", {"error": "Please sign in to play Rated matches."})
        return
    player = {
        "sid": sid,
        "user_id": user["id"] if user else None,
        "username": user["username"] if user else "Guest",
        "elo": get_user_rating(user["id"], time_sec) if user else 1200,
    }
    remove_from_queues(sid)
    key = (rules, is_rated, time_sec)
    candidates = [p for p in waiting_queue.get(key, []) if p["sid"] != sid]
    if candidates:
        candidates.sort(key=lambda p: abs(p["elo"] - player["elo"]))
        opponent = candidates[0]
        waiting_queue[key] = [p for p in waiting_queue[key] if p["sid"] != opponent["sid"]]
        if not waiting_queue[key]:
            del waiting_queue[key]
        att, dfn = (player, opponent) if random.random() < 0.5 else (opponent, player)
        start_online_game(att, dfn, rules, is_rated, time_sec)
    else:
        waiting_queue.setdefault(key, []).append(player)
        emit("waiting_for_opponent", {"rules": rules, "rated": is_rated, "timeSec": time_sec})


@socketio.on("cancel_matchmaking")
def on_cancel_matchmaking():
    remove_from_queues(request.sid)
    emit("matchmaking_cancelled")


@socketio.on("online_move")
def on_online_move(data):
    sid = request.sid
    room_id = sid_to_room.get(sid)
    if not room_id or room_id not in games:
        return
    game = games[room_id]
    if game["finished"]:
        return
    move_str = (data or {}).get("move", "")
    state = game["state"]
    expected_sid = game["attackers"]["sid"] if state["sideToMove"] == "attackers" else game["defenders"]["sid"]
    if sid != expected_sid or move_str not in state["legalMoves"]:
        return
    game["takeback_from"] = None
    game["moves"].append(move_str)
    new_state = parse_engine_state(game["moves"], rules=game["rules"], depth=None)
    game["state"] = new_state
    if new_state["result"] != "ongoing":
        game["finished"] = True
        saved_id = save_game_record(
            owner_id=game["attackers"].get("user_id") or game["defenders"].get("user_id"),
            mode="online",
            rules=game.get("rules", "copenhagen"),
            time_sec=game.get("time_sec", 0),
            is_rated=bool(game.get("rated")),
            att_id=game["attackers"].get("user_id"),
            def_id=game["defenders"].get("user_id"),
            att_name=game["attackers"].get("username", "Attackers"),
            def_name=game["defenders"].get("username", "Defenders"),
            att_elo=game["attackers"].get("elo"),
            def_elo=game["defenders"].get("elo"),
            result=new_state["result"],
            moves_list=game.get("moves", []),
        )
        game["saved_id"] = saved_id
        if game["rated"] and new_state["result"] in ("attackers_win", "defenders_win", "draw"):
            update_elo(game["attackers"]["user_id"], game["defenders"]["user_id"], new_state["result"], game["time_sec"], game.get("rules", "copenhagen"))
    socketio.emit("game_update", {
        "moves": game["moves"],
        "lastMove": move_str,
        "state": new_state,
    }, room=room_id)


@socketio.on("offer_takeback")
def on_offer_takeback():
    sid = request.sid
    room_id = sid_to_room.get(sid)
    if not room_id or room_id not in games:
        return
    game = games[room_id]
    if game["finished"] or game["rated"] or not game["moves"]:
        return
    game["takeback_from"] = sid
    opp_sid = game["defenders"]["sid"] if sid == game["attackers"]["sid"] else game["attackers"]["sid"]
    socketio.emit("takeback_offered", {}, to=opp_sid)


@socketio.on("accept_takeback")
def on_accept_takeback():
    sid = request.sid
    room_id = sid_to_room.get(sid)
    if not room_id or room_id not in games:
        return
    game = games[room_id]
    if game["finished"] or game["rated"] or not game["takeback_from"] or game["takeback_from"] == sid:
        return
    game["takeback_from"] = None
    if game["moves"]:
        game["moves"].pop()
    new_state = parse_engine_state(game["moves"], rules=game["rules"], depth=None)
    game["state"] = new_state
    socketio.emit("takeback_accepted", {"moves": game["moves"], "state": new_state}, room=room_id)


@socketio.on("offer_rematch")
def on_offer_rematch():
    sid = request.sid
    room_id = sid_to_room.get(sid)
    if not room_id or room_id not in games:
        return
    game = games[room_id]
    if not game["finished"]:
        return
    game["rematch_from"] = sid
    opp_sid = game["defenders"]["sid"] if sid == game["attackers"]["sid"] else game["attackers"]["sid"]
    socketio.emit("rematch_offered", {}, to=opp_sid)


@socketio.on("accept_rematch")
def on_accept_rematch():
    sid = request.sid
    room_id = sid_to_room.get(sid)
    if not room_id or room_id not in games:
        return
    game = games[room_id]
    if not game["finished"] or not game["rematch_from"] or game["rematch_from"] == sid:
        return
    # Otočení rolí pro odvetu
    new_att = game["defenders"]
    new_dfn = game["attackers"]
    if new_att["user_id"]:
        new_att = {**new_att, "elo": get_user_rating(new_att["user_id"], game["time_sec"])}
    if new_dfn["user_id"]:
        new_dfn = {**new_dfn, "elo": get_user_rating(new_dfn["user_id"], game["time_sec"])}
    start_online_game(new_att, new_dfn, game["rules"], game["rated"], game["time_sec"])


def _save_online_game(game: dict, winner: str, reason: str) -> None:
    if not game.get("moves"):
        return
    att = game["attackers"]
    dfn = game["defenders"]
    save_game_record(
        owner_id=att.get("user_id") or dfn.get("user_id"),
        mode="online",
        rules=game.get("rules", "copenhagen"),
        time_sec=game.get("time_sec", 0),
        is_rated=bool(game.get("rated")),
        att_id=att.get("user_id"),
        def_id=dfn.get("user_id"),
        att_name=att.get("username") or att.get("name") or "Guest",
        def_name=dfn.get("username") or dfn.get("name") or "Guest",
        att_elo=att.get("elo"),
        def_elo=dfn.get("elo"),
        result=f"{winner}_win",
        moves_list=list(game["moves"]),
        reason=reason,
    )


@socketio.on("online_resign")
def on_online_resign():
    sid = request.sid
    room_id = sid_to_room.get(sid)
    if not room_id or room_id not in games:
        return
    game = games[room_id]
    if game["finished"]:
        return
    game["finished"] = True
    winner = "defenders" if sid == game["attackers"]["sid"] else "attackers"
    if game["rated"]:
        update_elo(game["attackers"]["user_id"], game["defenders"]["user_id"], f"{winner}_win", game["time_sec"], game.get("rules", "copenhagen"))
    _save_online_game(game, winner, "Opponent resigned.")
    socketio.emit("game_over_online", {"winner": winner, "reason": "Opponent resigned."}, room=room_id)


@socketio.on("disconnect")
def on_disconnect():
    sid = request.sid
    remove_from_queues(sid)
    room_id = sid_to_room.pop(sid, None)
    if room_id and room_id in games:
        game = games[room_id]
        if not game["finished"]:
            game["finished"] = True
            winner = "defenders" if sid == game["attackers"]["sid"] else "attackers"
            if game["rated"]:
                update_elo(game["attackers"]["user_id"], game["defenders"]["user_id"], f"{winner}_win", game["time_sec"], game.get("rules", "copenhagen"))
            _save_online_game(game, winner, "Opponent disconnected.")
            socketio.emit("game_over_online", {"winner": winner, "reason": "Opponent disconnected."}, room=room_id)
        leave_room(room_id, sid=sid)




def _ensure_games_table():
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS games (
                id TEXT PRIMARY KEY,
                rules TEXT NOT NULL,
                time_sec INTEGER NOT NULL,
                is_rated INTEGER NOT NULL DEFAULT 0,
                owner_id INTEGER,
                mode TEXT NOT NULL DEFAULT 'online',
                attackers_id INTEGER,
                defenders_id INTEGER,
                attackers_name TEXT NOT NULL,
                defenders_name TEXT NOT NULL,
                attackers_elo INTEGER,
                defenders_elo INTEGER,
                result TEXT NOT NULL,
                reason TEXT DEFAULT '',
                moves TEXT NOT NULL,
                pgn TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (attackers_id) REFERENCES users(id),
                FOREIGN KEY (defenders_id) REFERENCES users(id)
            )
            """
        )
        conn.commit()


def format_moves_pgn(moves_list: list[str], rules: str, att_name: str, def_name: str, result: str) -> str:
    res_tag = "1-0" if result == "attackers_win" else "0-1" if result == "defenders_win" else "1/2-1/2"
    headers = [
        f'[Variant "{rules}"]',
        f'[Attackers "{att_name}"]',
        f'[Defenders "{def_name}"]',
        f'[Result "{res_tag}"]',
    ]
    body_parts = []
    for i, m in enumerate(moves_list):
        if i % 2 == 0:
            body_parts.append(f"{i // 2 + 1}.")
        body_parts.append(m)
    body_parts.append(res_tag)
    return "\n".join(headers) + "\n\n" + " ".join(body_parts)


def save_game_record(
    rules: str,
    time_sec: int,
    is_rated: bool,
    att_id: int | None,
    def_id: int | None,
    att_name: str,
    def_name: str,
    att_elo: int | None,
    def_elo: int | None,
    result: str,
    moves_list: list[str],
    reason: str = "",
    owner_id: int | None = None,
    mode: str = "online",
) -> str:
    game_id = str(uuid.uuid4())[:10]
    pgn = format_moves_pgn(moves_list, rules, att_name, def_name, result)
    moves_str = " ".join(moves_list)
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO games (
                id, rules, time_sec, is_rated,
                owner_id, mode,
                attackers_id, defenders_id,
                attackers_name, defenders_name,
                attackers_elo, defenders_elo,
                result, reason, moves, pgn
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                game_id, rules, time_sec, 1 if is_rated else 0,
                owner_id, mode,
                att_id, def_id,
                att_name, def_name,
                att_elo, def_elo,
                result, reason, moves_str, pgn,
            ),
        )
        conn.commit()
    return game_id


_ensure_games_table()

def _ensure_games_columns():
    with get_db() as conn:
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(games)").fetchall()}
        if "owner_id" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN owner_id INTEGER")
        if "mode" not in cols:
            conn.execute("ALTER TABLE games ADD COLUMN mode TEXT NOT NULL DEFAULT 'online'")
        conn.commit()
_ensure_games_columns()




@app.route("/api/games", methods=["POST"])
def api_save_game():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    data = request.get_json(silent=True) or {}
    rules = str(data.get("rules") or "copenhagen")
    time_sec = int(data.get("time_sec") or 0)
    is_rated = bool(data.get("is_rated", False))
    mode = str(data.get("mode") or "vs_bot")
    result = str(data.get("result") or "")
    reason = str(data.get("reason") or "")
    moves_list = [str(m).strip() for m in (data.get("moves") or []) if str(m).strip()]
    if result not in ("attackers_win", "defenders_win", "draw", "gameover"):
        return jsonify({"error": "Invalid result."}), 400
    if not moves_list:
        return jsonify({"error": "Empty moves list."}), 400

    user_dict = get_user_dict(uid) or {}
    uname = user_dict.get("username", "Player")
    uelo = user_dict.get("elo")
    side = data.get("side")
    if mode in ("local", "bot_vs_bot") and (data.get("attackers_name") or data.get("defenders_name")):
        att_id, def_id = None, None
        att_name = str(data.get("attackers_name") or "Player 1")
        def_name = str(data.get("defenders_name") or "Player 2")
        att_elo = data.get("attackers_elo")
        def_elo = data.get("defenders_elo")
    elif side == "defenders":
        att_id, def_id = None, uid
        att_name, def_name = str(data.get("opponent_name") or "Bot"), uname
        att_elo, def_elo = data.get("opponent_elo"), uelo
    else:
        att_id, def_id = uid, None
        att_name, def_name = uname, str(data.get("opponent_name") or "Bot")
        att_elo, def_elo = uelo, data.get("opponent_elo")

    game_id = save_game_record(
        rules=rules,
        time_sec=time_sec,
        is_rated=is_rated,
        att_id=att_id,
        def_id=def_id,
        att_name=att_name,
        def_name=def_name,
        att_elo=att_elo,
        def_elo=def_elo,
        result=result,
        moves_list=moves_list,
        reason=reason,
        owner_id=uid,
        mode=mode,
    )
    return jsonify({"id": game_id}), 201

@app.route("/api/games/history", methods=["GET"])
def api_games_history():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, rules, time_sec, is_rated,
                   attackers_id, defenders_id,
                   attackers_name, defenders_name,
                   attackers_elo, defenders_elo,
                   result, reason, created_at
            FROM games
            WHERE owner_id = ? OR attackers_id = ? OR defenders_id = ?
            ORDER BY created_at DESC
            LIMIT 200
            """,
            (uid, uid, uid),
        ).fetchall()
    return jsonify({"games": [dict(r) for r in rows]})


@app.route("/api/games/<game_id>", methods=["GET"])
def api_game_detail(game_id: str):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
    if not row:
        return jsonify({"error": "Game not found."}), 404
    d = dict(row)
    d["moves_list"] = [m for m in d["moves"].split() if m]
    return jsonify({"game": d})




@app.route("/api/users/search", methods=["GET"])
def api_users_search():
    q = (request.args.get("q") or "").strip()
    if len(q) < 1:
        return jsonify({"users": []})
    esc = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, username, elo, wins, losses, draws
            FROM users
            WHERE LOWER(username) LIKE LOWER(?) ESCAPE '\\'
            ORDER BY
                CASE WHEN LOWER(username) LIKE LOWER(?) ESCAPE '\\' THEN 0 ELSE 1 END,
                username ASC
            LIMIT 10
            """,
            (f"%{esc}%", f"{esc}%"),
        ).fetchall()
    return jsonify({"users": [dict(r) for r in rows]})


@app.route("/api/users/<username>", methods=["GET"])
def api_user_profile(username: str):
    uname = (username or "").strip()
    with get_db() as conn:
        row = conn.execute(
            "SELECT id FROM users WHERE LOWER(username) = LOWER(?)",
            (uname,),
        ).fetchone()
        if not row:
            return jsonify({"error": "User not found."}), 404
        uid = row["id"]
        profile = get_user_dict(uid)
        if not profile:
            return jsonify({"error": "User not found."}), 404

        mode_rows = conn.execute(
            """
            SELECT rules, time_sec, elo, wins, losses, draws
            FROM user_mode_ratings
            WHERE user_id = ?
            """,
            (uid,),
        ).fetchall()
        mode_ratings: dict[str, dict[str, dict]] = {}
        for r in mode_rows:
            rd = dict(r)
            rd["provisional"] = (rd["wins"] + rd["losses"] + rd["draws"]) < 10
            mode_ratings.setdefault(r["rules"], {})[str(r["time_sec"])] = rd

        recent_games = conn.execute(
            """
            SELECT id, rules, time_sec, is_rated,
                   attackers_id, defenders_id,
                   attackers_name, defenders_name,
                   attackers_elo, defenders_elo,
                   result, reason, created_at
            FROM games
            WHERE attackers_id = ? OR defenders_id = ?
            ORDER BY created_at DESC
            LIMIT 30
            """,
            (uid, uid),
        ).fetchall()

        viewer_id = session.get("user_id")
        relation = "self" if viewer_id == uid else "none"
        if viewer_id and viewer_id != uid:
            f_row = conn.execute(
                "SELECT user_id, status FROM friends WHERE user_id = ? AND friend_id = ?",
                (viewer_id, uid),
            ).fetchone()
            r_row = conn.execute(
                "SELECT user_id, status FROM friends WHERE user_id = ? AND friend_id = ?",
                (uid, viewer_id),
            ).fetchone()
            if (f_row and f_row["status"] == "accepted") or (r_row and r_row["status"] == "accepted"):
                relation = "friends"
            elif f_row and f_row["status"] == "pending":
                relation = "outgoing_pending"
            elif r_row and r_row["status"] == "pending":
                relation = "incoming_pending"

    profile["mode_ratings"] = mode_ratings
    return jsonify({
        "user": profile,
        "relation": relation,
        "games": [dict(g) for g in recent_games],
    })

@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_spa(path):
    if path.startswith("api/") or path.startswith("socket.io/"):
        return jsonify({"error": "Not found"}), 404
    full_path = os.path.join(app.static_folder or "static", path)
    if path and os.path.isfile(full_path):
        return send_from_directory(app.static_folder or "static", path)
    return send_from_directory(app.static_folder or "static", "index.html")



def _serve_spa_index():
    static_dir = app.static_folder or os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
    return send_from_directory(static_dir, "index.html"), 200


@app.route("/game-review")
@app.route("/game-review/<path:sub>")
def spa_game_review(sub=""):
    return _serve_spa_index()


@app.route("/game-history")
@app.route("/game-history/<path:sub>")
@app.route("/player")
@app.route("/player/<path:sub>")
@app.route("/profile")
@app.route("/play")
@app.route("/play/<path:sub>")
@app.route("/game")
def spa_app_routes(sub=""):
    return _serve_spa_index()


@app.errorhandler(404)
def spa_404_fallback(err):
    req_path = request.path or ""
    if (
        request.method != "GET"
        or req_path.startswith("/api/")
        or req_path.startswith("/socket.io/")
        or req_path.startswith("/assets/")
    ):
        return (jsonify({"error": "Not found"}), 404) if req_path.startswith("/api/") else err
    return _serve_spa_index()



def _player_descriptor_for_sid(sid: str, fallback_side: str) -> dict:
    uid = session.get("user_id")
    if uid:
        u = get_user_dict(uid)
        if u:
            return {
                "user_id": u["id"],
                "username": u["username"],
                "elo": u.get("elo", 1200),
                "sid": sid,
            }
    suffix = sid[-4:] if sid else "guest"
    label = "Attackers" if fallback_side == "attackers" else "Defenders"
    return {
        "user_id": None,
        "username": f"Guest ({label}-{suffix})",
        "elo": 1200,
        "sid": sid,
    }


@socketio.on("create_friend_room")
def on_create_friend_room(data):
    payload = data or {}
    rules = str(payload.get("rules") or "copenhagen")
    time_sec = max(0, int(payload.get("time_sec") or 0))
    creator_side = payload.get("side")
    if creator_side not in ("attackers", "defenders", "random"):
        creator_side = "random"
    custom_rules = payload.get("custom_rules")

    code = uuid.uuid4().hex[:8]
    friend_invites[code] = {
        "code": code,
        "rules": rules,
        "time_sec": time_sec,
        "custom_rules": custom_rules if rules == "custom" else None,
        "creator_side": creator_side,
        "creator_sid": request.sid,
        "creator_user_id": session.get("user_id"),
        "room_id": None,
        "created_at": time.time(),
    }
    emit("friend_room_created", {"code": code, "rules": rules, "time_sec": time_sec})


@socketio.on("join_friend_room")
def on_join_friend_room(data):
    code = str((data or {}).get("code") or "").strip()
    invite = friend_invites.get(code)
    if not invite:
        emit("match_error", {"error": "Friend invite link is invalid or expired."})
        return

    joiner_sid = request.sid
    creator_sid = invite["creator_sid"]

    if invite.get("room_id") and invite["room_id"] in games:
        game = games[invite["room_id"]]
        if joiner_sid == game["attackers"]["sid"]:
            side = "attackers"
        elif joiner_sid == game["defenders"]["sid"]:
            side = "defenders"
        else:
            emit("match_error", {"error": "This friend match has already started."})
            return
        emit(
            "match_found",
            {
                "roomId": game["room_id"],
                "rules": game["rules"],
                "rated": False,
                "side": side,
                "players": {
                    "attackers": {k: v for k, v in game["attackers"].items() if k != "sid"},
                    "defenders": {k: v for k, v in game["defenders"].items() if k != "sid"},
                },
                "state": game["state"],
                "moves": game["moves"],
            },
        )
        return

    if joiner_sid == creator_sid:
        emit("waiting_for_friend", {"code": code})
        return

    creator_side = invite["creator_side"]
    if creator_side == "random":
        creator_side = random.choice(["attackers", "defenders"])
    joiner_side = "defenders" if creator_side == "attackers" else "attackers"

    creator_player = _player_descriptor_for_sid(creator_sid, creator_side)
    joiner_player = _player_descriptor_for_sid(joiner_sid, joiner_side)

    att_player = creator_player if creator_side == "attackers" else joiner_player
    def_player = creator_player if creator_side == "defenders" else joiner_player

    rules = invite["rules"]
    custom_rules = invite.get("custom_rules")
    room_id = str(uuid.uuid4())[:8]
    initial_state = parse_engine_state([], rules=rules, custom_rules=custom_rules, depth=None)

    games[room_id] = {
        "room_id": room_id,
        "rules": rules,
        "custom_rules": custom_rules,
        "rated": False,
        "mode": "friend",
        "time_sec": invite["time_sec"],
        "moves": [],
        "state": initial_state,
        "attackers": att_player,
        "defenders": def_player,
        "finished": False,
        "takeback_from": None,
    }
    invite["room_id"] = room_id

    sid_to_room[att_player["sid"]] = room_id
    sid_to_room[def_player["sid"]] = room_id

    players_payload = {
        "attackers": {k: v for k, v in att_player.items() if k != "sid"},
        "defenders": {k: v for k, v in def_player.items() if k != "sid"},
    }
    base_payload = {
        "roomId": room_id,
        "rules": rules,
        "rated": False,
        "players": players_payload,
        "state": initial_state,
        "moves": [],
    }
    socketio.emit("match_found", {**base_payload, "side": "attackers"}, to=att_player["sid"])
    socketio.emit("match_found", {**base_payload, "side": "defenders"}, to=def_player["sid"])


if __name__ == "__main__":
    socketio.run(app, host="0.0.0.0", port=5000, debug=True, allow_unsafe_werkzeug=True)


user_id_to_sid = {}


@socketio.on("register_user")
def on_register_user():
    uid = session.get("user_id")
    if uid:
        user_id_to_sid[uid] = request.sid


@socketio.on("challenge_friend")
def on_challenge_friend(data):
    uid = session.get("user_id")
    if not uid:
        return emit("error_msg", {"message": "Sign in to challenge a friend."})
    friend_id = data.get("friendId")
    rules = data.get("rules", "fetlar")
    time_sec = int(data.get("timeSec", 300))
    is_rated = bool(data.get("rated", False))
    target_sid = user_id_to_sid.get(friend_id)
    if not target_sid:
        return emit("error_msg", {"message": "Friend is currently offline."})
    me = get_user_dict(uid)
    emit(
        "friend_challenge_received",
        {
            "fromId": uid,
            "fromUsername": me["username"] if me else "Player",
            "fromElo": me["elo"] if me else 1200,
            "rules": rules,
            "timeSec": time_sec,
            "rated": is_rated,
        },
        to=target_sid,
    )


@socketio.on("accept_friend_challenge")
def on_accept_friend_challenge(data):
    uid = session.get("user_id")
    if not uid:
        return
    challenger_id = data.get("fromId")
    rules = data.get("rules", "fetlar")
    time_sec = int(data.get("timeSec", 300))
    is_rated = bool(data.get("rated", False))
    challenger_sid = user_id_to_sid.get(challenger_id)
    if not challenger_sid:
        return emit("error_msg", {"message": "Challenger is no longer online."})
    c_user = get_user_dict(challenger_id)
    m_user = get_user_dict(uid)
    if not c_user or not m_user:
        return
    att = {"sid": challenger_sid, "user_id": challenger_id, "username": c_user["username"], "elo": get_user_rating(challenger_id, time_sec)}
    dfn = {"sid": request.sid, "user_id": uid, "username": m_user["username"], "elo": get_user_rating(uid, time_sec)}
    start_online_game(att, dfn, rules=rules, is_rated=is_rated, time_sec=time_sec)


@socketio.on("decline_friend_challenge")
def on_decline_friend_challenge(data):
    from_id = (data or {}).get("fromId")
    challenger_sid = user_id_to_sid.get(from_id)
    if challenger_sid:
        emit("friend_challenge_declined", {"message": "Friend declined the invite."}, to=challenger_sid)
