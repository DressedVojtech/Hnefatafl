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


from .db import (
    ensure_user_mode_ratings,
    ensure_user_ratings,
    get_db,
    get_user_dict,
    get_user_rating,
    init_db,
    send_email,
    set_db_path,
    update_elo,
)

set_db_path(DB_PATH)


from .engine import (
    ENGINE_PATH,
    build_rules_command,
    parse_engine_state,
    parse_single_block,
    run_engine_commands,
)

from .games_store import (
    ensure_games_columns as _store_ensure_games_columns,
    ensure_games_table as _store_ensure_games_table,
    format_moves_pgn as _store_format_moves_pgn,
    save_game_record as _store_save_game_record,
)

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








from .sockets import register_socket_handlers

register_socket_handlers(
    socketio,
    waiting_queue=waiting_queue,
    games=games,
    friend_invites=friend_invites,
    sid_to_room=sid_to_room,
    get_db=get_db,
    get_user_dict=get_user_dict,
    get_user_rating=get_user_rating,
    parse_engine_state=parse_engine_state,
    update_elo=update_elo,
    save_online_game=_save_online_game,
    time_controls=TIME_CONTROLS,
)

def _ensure_games_table():
    return _store_ensure_games_table(get_db)

def format_moves_pgn(moves_list: list[str], rules: str, att_name: str, def_name: str, result: str) -> str:
    return _store_format_moves_pgn(moves_list, rules, att_name, def_name, result)

def save_game_record(
    user_id,
    game_uid,
    rules,
    time_sec,
    is_rated,
    mode,
    side,
    opponent_name,
    opponent_elo,
    attackers_name,
    defenders_name,
    attackers_elo,
    defenders_elo,
    result,
    reason,
    moves_list,
    pgn=None,
):
    return _store_save_game_record(
        get_db,
        user_id=user_id,
        game_uid=game_uid,
        rules=rules,
        time_sec=time_sec,
        is_rated=is_rated,
        mode=mode,
        side=side,
        opponent_name=opponent_name,
        opponent_elo=opponent_elo,
        attackers_name=attackers_name,
        defenders_name=defenders_name,
        attackers_elo=attackers_elo,
        defenders_elo=defenders_elo,
        result=result,
        reason=reason,
        moves_list=moves_list,
        pgn=pgn,
    )

def _ensure_games_columns():
    return _store_ensure_games_columns(get_db)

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









if __name__ == "__main__":
    socketio.run(app, host="0.0.0.0", port=5000, debug=True, allow_unsafe_werkzeug=True)


user_id_to_sid = {}






