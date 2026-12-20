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
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "hnefatafl.db")

waiting_queue: dict[str, str] = {}   # rules -> waiting sid
games: dict[str, dict] = {}          # room_id -> game state
sid_to_room: dict[str, str] = {}     # sid -> room_id


def get_db():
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
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()


init_db()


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


# --- AUTH API (SQLite + Werkzeug password hashing) ---

@app.route("/api/auth/me", methods=["GET"])
def auth_me():
    uid = session.get("user_id")
    username = session.get("username")
    if not uid or not username:
        return jsonify({"user": None})
    return jsonify({"user": {"id": uid, "username": username}})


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
    return jsonify({"user": {"id": user_id, "username": username}}), 201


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
    return jsonify({"user": {"id": row["id"], "username": row["username"]}})


@app.route("/api/auth/logout", methods=["POST"])
def auth_logout():
    session.clear()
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


# --- WEBSOCKET ONLINE MATCHMAKING ---

def remove_from_queues(sid: str):
    for key in [k for k, v in waiting_queue.items() if v == sid]:
        del waiting_queue[key]


@socketio.on("find_match")
def on_find_match(data):
    sid = request.sid
    rules = (data or {}).get("rules", "copenhagen")
    if rules == "custom":
        emit("match_error", {"error": "Custom rules are not supported in random matchmaking."})
        return

    remove_from_queues(sid)

    if rules in waiting_queue and waiting_queue[rules] != sid:
        opponent_sid = waiting_queue.pop(rules)
        room_id = str(uuid.uuid4())[:8]

        if random.random() < 0.5:
            att_sid, def_sid = sid, opponent_sid
        else:
            att_sid, def_sid = opponent_sid, sid

        initial_state = parse_engine_state([], rules=rules, depth=None)

        games[room_id] = {
            "room_id": room_id,
            "rules": rules,
            "moves": [],
            "attackers_sid": att_sid,
            "defenders_sid": def_sid,
            "state": initial_state,
            "finished": False,
        }
        sid_to_room[att_sid] = room_id
        sid_to_room[def_sid] = room_id

        join_room(room_id, sid=att_sid)
        join_room(room_id, sid=def_sid)

        socketio.emit("match_found", {
            "roomId": room_id,
            "rules": rules,
            "side": "attackers",
            "state": initial_state,
            "moves": [],
        }, to=att_sid)

        socketio.emit("match_found", {
            "roomId": room_id,
            "rules": rules,
            "side": "defenders",
            "state": initial_state,
            "moves": [],
        }, to=def_sid)
    else:
        waiting_queue[rules] = sid
        emit("waiting_for_opponent", {"rules": rules})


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
        game["attackers_sid"] if state["sideToMove"] == "attackers" else game["defenders_sid"]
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
    winner = "defenders" if sid == game["attackers_sid"] else "attackers"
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
            winner = "defenders" if sid == game["attackers_sid"] else "attackers"
            socketio.emit("game_over_online", {
                "winner": winner,
                "reason": "Opponent disconnected.",
            }, room=room_id)
        leave_room(room_id, sid=sid)


if __name__ == "__main__":
    socketio.run(app, host="0.0.0.0", port=5000, debug=True, allow_unsafe_werkzeug=True)
