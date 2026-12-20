import os
import random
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

# waiting_queue[(rules, is_rated)] = [{"sid": ..., "user_id": ..., "username": ..., "elo": ...}, ...]
waiting_queue: dict[tuple[str, bool], list[dict]] = {}
games: dict[str, dict] = {}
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
        # Bezpečná migrace pro starší DB bez ELO sloupců
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        for col, ddl in [
            ("elo", "INTEGER NOT NULL DEFAULT 1200"),
            ("wins", "INTEGER NOT NULL DEFAULT 0"),
            ("losses", "INTEGER NOT NULL DEFAULT 0"),
            ("draws", "INTEGER NOT NULL DEFAULT 0"),
        ]:
            if col not in cols:
                conn.execute(f"ALTER TABLE users ADD COLUMN {col} {ddl}")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS friends (
                user_id INTEGER NOT NULL,
                friend_id INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id, friend_id),
                FOREIGN KEY (user_id) REFERENCES users(id),
                FOREIGN KEY (friend_id) REFERENCES users(id)
            )
            """
        )
        conn.commit()


init_db()


def update_elo(att_id: int | None, def_id: int | None, outcome: str):
    """outcome: 'attackers_win' | 'defenders_win' | 'draw'"""
    if not att_id or not def_id:
        return
    k = 32
    with get_db() as conn:
        att = conn.execute("SELECT id, elo FROM users WHERE id = ?", (att_id,)).fetchone()
        dfn = conn.execute("SELECT id, elo FROM users WHERE id = ?", (def_id,)).fetchone()
        if not att or not dfn:
            return

        r_a, r_d = att["elo"], dfn["elo"]
        e_a = 1.0 / (1.0 + 10.0 ** ((r_d - r_a) / 400.0))
        e_d = 1.0 - e_a

        if outcome == "attackers_win":
            s_a, s_d = 1.0, 0.0
            conn.execute("UPDATE users SET wins = wins + 1 WHERE id = ?", (att_id,))
            conn.execute("UPDATE users SET losses = losses + 1 WHERE id = ?", (def_id,))
        elif outcome == "defenders_win":
            s_a, s_d = 0.0, 1.0
            conn.execute("UPDATE users SET losses = losses + 1 WHERE id = ?", (att_id,))
            conn.execute("UPDATE users SET wins = wins + 1 WHERE id = ?", (def_id,))
        else:
            s_a, s_d = 0.5, 0.5
            conn.execute("UPDATE users SET draws = draws + 1 WHERE id = ?", (att_id,))
            conn.execute("UPDATE users SET draws = draws + 1 WHERE id = ?", (def_id,))

        new_a = max(100, round(r_a + k * (s_a - e_a)))
        new_d = max(100, round(r_d + k * (s_d - e_d)))
        conn.execute("UPDATE users SET elo = ? WHERE id = ?", (new_a, att_id))
        conn.execute("UPDATE users SET elo = ? WHERE id = ?", (new_d, def_id))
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
            elif "game over" in line:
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
        "bestMove": best_move,
        "pv": pv,
        "nodes": nodes,
        "timeMs": time_ms,
        "result": result,
    }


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


def get_user_dict(user_id: int) -> dict | None:
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, username, elo, wins, losses, draws, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
    if not row:
        return None
    return dict(row)


# --- AUTH & PROFILE API ---

@app.route("/api/auth/me", methods=["GET"])
def auth_me():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"user": None})
    user = get_user_dict(uid)
    return jsonify({"user": user})


@app.route("/api/auth/register", methods=["POST"])
def auth_register():
    data = request.get_json(force=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    if len(username) < 3 or len(username) > 24:
        return jsonify({"error": "Username must be 3–24 characters."}), 400
    if len(password) < 4:
        return jsonify({"error": "Password must be at least 4 characters."}), 400

    pw_hash = generate_password_hash(password)
    try:
        with get_db() as conn:
            cur = conn.execute(
                "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                (username, pw_hash),
            )
            conn.commit()
            user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({"error": "Username is already taken."}), 409

    session["user_id"] = user_id
    session["username"] = username
    return jsonify({"user": get_user_dict(user_id)}), 201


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

    with get_db() as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (uid,)).fetchone()
        if not row or not check_password_hash(row["password_hash"], old_pw):
            return jsonify({"error": "Current password is incorrect."}), 401
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (generate_password_hash(new_pw), uid),
        )
        conn.commit()
    return jsonify({"ok": True})


@app.route("/api/friends", methods=["GET"])
def friends_list():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"error": "Not authenticated."}), 401
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT u.id, u.username, u.elo, u.wins, u.losses, u.draws
            FROM friends f
            JOIN users u ON u.id = f.friend_id
            WHERE f.user_id = ?
            ORDER BY u.username ASC
            """,
            (uid,),
        ).fetchall()
    return jsonify({"friends": [dict(r) for r in rows]})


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
        conn.execute(
            "INSERT OR IGNORE INTO friends (user_id, friend_id) VALUES (?, ?)",
            (uid, target["id"]),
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
        conn.execute("DELETE FROM friends WHERE user_id = ? AND friend_id = ?", (uid, friend_id))
        conn.commit()
    return jsonify({"ok": True})


# --- REST API (local play, bot, review) ---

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
        state = parse_engine_state(moves, rules=rules, custom_rules=custom_rules, depth=3)
        return jsonify(state)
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
        state = parse_engine_state(moves, rules=rules, custom_rules=custom_rules, depth=depth)
        return jsonify(state)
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
        positions = []
        for chunk in chunks[1:]:
            pos = parse_single_block(chunk.strip().splitlines())
            positions.append(pos)

        return jsonify({"positions": positions, "depth": depth, "rules": rules})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# --- WEBSOCKET ONLINE MATCHMAKING (ELO-closest) ---

def remove_from_queues(sid: str):
    for key in list(waiting_queue.keys()):
        waiting_queue[key] = [p for p in waiting_queue[key] if p["sid"] != sid]
        if not waiting_queue[key]:
            del waiting_queue[key]


@socketio.on("find_match")
def on_find_match(data):
    sid = request.sid
    data = data or {}
    rules = data.get("rules", "copenhagen")
    is_rated = bool(data.get("rated", False))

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
        "elo": user["elo"] if user else 1200,
    }

    remove_from_queues(sid)
    key = (rules, is_rated)
    candidates = [p for p in waiting_queue.get(key, []) if p["sid"] != sid]

    if candidates:
        # Vyber soupeře s nejbližším ELO
        candidates.sort(key=lambda p: abs(p["elo"] - player["elo"]))
        opponent = candidates[0]
        waiting_queue[key] = [p for p in waiting_queue[key] if p["sid"] != opponent["sid"]]
        if not waiting_queue[key]:
            del waiting_queue[key]

        room_id = str(uuid.uuid4())[:8]
        if random.random() < 0.5:
            att, dfn = player, opponent
        else:
            att, dfn = opponent, player

        initial_state = parse_engine_state([], rules=rules, depth=None)
        games[room_id] = {
            "room_id": room_id,
            "rules": rules,
            "rated": is_rated,
            "moves": [],
            "attackers": att,
            "defenders": dfn,
            "state": initial_state,
            "finished": False,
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
                "side": side_name,
                "players": players_payload,
                "state": initial_state,
                "moves": [],
            }, to=p_obj["sid"])
    else:
        waiting_queue.setdefault(key, []).append(player)
        emit("waiting_for_opponent", {"rules": rules, "rated": is_rated})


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
    expected_sid = (
        game["attackers"]["sid"] if state["sideToMove"] == "attackers" else game["defenders"]["sid"]
    )
    if sid != expected_sid:
        emit("move_rejected", {"reason": "Not your turn"})
        return

    if move_str not in state["legalMoves"]:
        emit("move_rejected", {"reason": "Illegal move"})
        return

    game["moves"].append(move_str)
    new_state = parse_engine_state(game["moves"], rules=game["rules"], depth=None)
    game["state"] = new_state

    if new_state["result"] != "ongoing":
        game["finished"] = True
        if game["rated"] and new_state["result"] in ("attackers_win", "defenders_win", "draw"):
            update_elo(game["attackers"]["user_id"], game["defenders"]["user_id"], new_state["result"])

    socketio.emit("game_update", {
        "moves": game["moves"],
        "lastMove": move_str,
        "state": new_state,
    }, room=room_id)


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
        update_elo(game["attackers"]["user_id"], game["defenders"]["user_id"], f"{winner}_win")

    socketio.emit("game_over_online", {
        "winner": winner,
        "reason": "Opponent resigned.",
    }, room=room_id)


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
                update_elo(game["attackers"]["user_id"], game["defenders"]["user_id"], f"{winner}_win")
            socketio.emit("game_over_online", {
                "winner": winner,
                "reason": "Opponent disconnected.",
            }, room=room_id)
        leave_room(room_id, sid=sid)


if __name__ == "__main__":
    socketio.run(app, host="0.0.0.0", port=5000, debug=True, allow_unsafe_werkzeug=True)
