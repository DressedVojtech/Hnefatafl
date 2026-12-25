import hashlib
import random
import secrets
import time
from typing import Any, Callable
from flask import Blueprint, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash


def create_auth_blueprint(
    *,
    get_db: Callable[[], Any],
    send_email: Callable[[str, str, str], None],
    ensure_user_ratings: Callable[[int], None],
    ensure_user_mode_ratings: Callable[..., None],
    get_user_dict: Callable[[int], dict | None],
    get_user_rating: Callable[[int, int], int],
) -> Blueprint:
    bp = Blueprint("auth_api", __name__)

    def _hash_token(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    @bp.route("/api/auth/me", methods=["GET"])
    def auth_me():
        if not session.get("guest_id"):
            import uuid
            session["guest_id"] = uuid.uuid4().hex
        uid = session.get("user_id")
        if not uid:
            return jsonify({"user": None})
        user = get_user_dict(uid)
        return jsonify({"user": user})

    @bp.route("/api/auth/register", methods=["POST"])
    def auth_register():
        data = request.get_json(silent=True) or {}
        username = (data.get("username") or "").strip()
        password = data.get("password") or ""
        email = (data.get("email") or "").strip().lower() or None

        if len(username) < 3 or len(username) > 24:
            return jsonify({"error": "Username must be 3-24 characters."}), 400
        if len(password) < 6:
            return jsonify({"error": "Password must be at least 6 characters."}), 400

        pw_hash = generate_password_hash(password)
        conn = get_db()
        try:
            existing = conn.execute(
                "SELECT id FROM users WHERE lower(username) = lower(?)", (username,)
            ).fetchone()
            if existing:
                return jsonify({"error": "Username is already taken."}), 409

            if email:
                code = f"{random.randint(0, 999999):06d}"
                expires_at = int(time.time()) + 900
                conn.execute(
                    """
                    INSERT OR REPLACE INTO pending_registrations
                        (email, username, password_hash, code_hash, expires_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (email, username, pw_hash, _hash_token(code), expires_at),
                )
                conn.commit()
                try:
                    send_email(
                        email,
                        "Hnefatafl — verification code",
                        f"Your verification code is: {code}\nValid for 15 minutes.",
                    )
                except Exception:
                    pass
                return jsonify({"pendingVerification": True, "email": email})

            cur = conn.execute(
                "INSERT INTO users (username, password_hash, email_verified) VALUES (?, ?, 0)",
                (username, pw_hash),
            )
            uid = cur.lastrowid
            conn.commit()
        finally:
            conn.close()

        ensure_user_ratings(uid)
        ensure_user_mode_ratings(uid)
        session.permanent = bool(data.get("remember", True))
        session["user_id"] = uid
        return jsonify({"user": get_user_dict(uid)})

    @bp.route("/api/auth/check-pending", methods=["GET"])
    def auth_check_pending():
        email = (request.args.get("email") or "").strip().lower()
        if not email:
            return jsonify({"pending": False})
        conn = get_db()
        try:
            row = conn.execute(
                "SELECT expires_at FROM pending_registrations WHERE email = ?",
                (email,),
            ).fetchone()
        finally:
            conn.close()
        if not row or int(row["expires_at"]) < int(time.time()):
            return jsonify({"pending": False})
        return jsonify({"pending": True, "expiresAt": row["expires_at"]})

    @bp.route("/api/auth/verify-email", methods=["POST"])
    def auth_verify_email():
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        code = (data.get("code") or "").strip()
        if not email or not code:
            return jsonify({"error": "Email and code are required."}), 400

        conn = get_db()
        try:
            row = conn.execute(
                "SELECT * FROM pending_registrations WHERE email = ?",
                (email,),
            ).fetchone()
            if not row or int(row["expires_at"]) < int(time.time()):
                return jsonify({"error": "Verification code expired or invalid."}), 400
            if row["code_hash"] != _hash_token(code):
                return jsonify({"error": "Invalid verification code."}), 400

            cur = conn.execute(
                """
                INSERT INTO users (username, password_hash, email, email_verified)
                VALUES (?, ?, ?, 1)
                """,
                (row["username"], row["password_hash"], email),
            )
            uid = cur.lastrowid
            conn.execute("DELETE FROM pending_registrations WHERE email = ?", (email,))
            conn.commit()
        finally:
            conn.close()

        ensure_user_ratings(uid)
        ensure_user_mode_ratings(uid)
        session["user_id"] = uid
        return jsonify({"user": get_user_dict(uid)})

    @bp.route("/api/auth/login", methods=["POST"])
    def auth_login():
        data = request.get_json(silent=True) or {}
        username = (data.get("username") or "").strip()
        password = data.get("password") or ""
        if not username or not password:
            return jsonify({"error": "Username and password are required."}), 400

        conn = get_db()
        try:
            row = conn.execute(
                "SELECT id, password_hash FROM users WHERE lower(username) = lower(?)",
                (username,),
            ).fetchone()
        finally:
            conn.close()

        if not row or not check_password_hash(row["password_hash"], password):
            return jsonify({"error": "Invalid username or password."}), 401

        uid = row["id"]
        ensure_user_ratings(uid)
        ensure_user_mode_ratings(uid)
        session.permanent = bool(data.get("remember", True))
        session["user_id"] = uid
        return jsonify({"user": get_user_dict(uid)})

    @bp.route("/api/auth/logout", methods=["POST"])
    def auth_logout():
        session.pop("user_id", None)
        return jsonify({"ok": True})


    @bp.route("/api/avatars/<path:filename>", methods=["GET"])
    def get_avatar(filename):
        import os
        from flask import send_from_directory
        avatar_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "avatars")
        return send_from_directory(avatar_dir, filename)

    @bp.route("/api/profile/avatar", methods=["POST"])
    def upload_avatar():
        import base64, os, time
        uid = session.get("user_id")
        if not uid:
            return jsonify({"error": "Not authenticated."}), 401

        data = request.get_json(silent=True) or {}
        data_url = data.get("image") or ""
        if not data_url.startswith(("data:image/webp;base64,", "data:image/jpeg;base64,", "data:image/png;base64,")):
            return jsonify({"error": "Invalid image format."}), 400

        header, b64 = data_url.split(",", 1)
        ext = "webp" if "webp" in header else ("png" if "png" in header else "jpg")
        try:
            raw = base64.b64decode(b64)
        except Exception:
            return jsonify({"error": "Invalid base64 image."}), 400

        if len(raw) > 2 * 1024 * 1024:
            return jsonify({"error": "Image too large (max 2 MB)."}), 400

        avatar_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "avatars")
        os.makedirs(avatar_dir, exist_ok=True)
        for old_ext in ("webp", "jpg", "png"):
            old_path = os.path.join(avatar_dir, f"{uid}.{old_ext}")
            if os.path.exists(old_path):
                try:
                    os.remove(old_path)
                except OSError:
                    pass

        filename = f"{uid}.{ext}"
        with open(os.path.join(avatar_dir, filename), "wb") as f:
            f.write(raw)

        avatar_url = f"/api/avatars/{filename}?v={int(time.time())}"
        conn = get_db()
        try:
            conn.execute("UPDATE users SET avatar_url = ? WHERE id = ?", (avatar_url, uid))
            conn.commit()
        finally:
            conn.close()

        return jsonify({"avatar_url": avatar_url, "user": get_user_dict(uid)})

    @bp.route("/api/profile/history", methods=["GET"])
    def profile_history():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"error": "Unauthorized"}), 401
        time_sec = int(request.args.get("timeSec", 0) or 0)
        rules = (request.args.get("rules") or "copenhagen").lower()
        conn = get_db()
        try:
            rows = conn.execute(
                """
                SELECT elo, delta, created_at
                FROM elo_history
                WHERE user_id = ? AND time_sec = ?
                ORDER BY id DESC
                LIMIT 50
                """,
                (uid, time_sec),
            ).fetchall()
        finally:
            conn.close()
        points = [
            {"elo": r["elo"], "delta": r["delta"], "createdAt": r["created_at"], "rules": rules}
            for r in reversed(rows)
        ]
        return jsonify({"points": points})

    @bp.route("/api/profile/password", methods=["POST"])
    def profile_change_password():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"error": "Unauthorized"}), 401
        data = request.get_json(silent=True) or {}
        current_pw = data.get("currentPassword") or ""
        new_pw = data.get("newPassword") or ""
        if len(new_pw) < 6:
            return jsonify({"error": "New password must be at least 6 characters."}), 400

        conn = get_db()
        try:
            row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (uid,)).fetchone()
            if not row or not check_password_hash(row["password_hash"], current_pw):
                return jsonify({"error": "Current password is incorrect."}), 400
            conn.execute(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                (generate_password_hash(new_pw), uid),
            )
            conn.commit()
        finally:
            conn.close()
        return jsonify({"ok": True})

    @bp.route("/api/profile/email", methods=["POST"])
    def profile_set_email():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"error": "Unauthorized"}), 401
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower() or None
        conn = get_db()
        try:
            conn.execute(
                "UPDATE users SET email = ?, email_verified = 0 WHERE id = ?",
                (email, uid),
            )
            conn.commit()
        finally:
            conn.close()
        return jsonify({"user": get_user_dict(uid)})

    @bp.route("/api/profile/delete-request", methods=["POST"])
    def profile_delete_request():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"error": "Unauthorized"}), 401
        user = get_user_dict(uid)
        if not user or not user.get("email"):
            return jsonify({"error": "No email associated with account."}), 400

        token = secrets.token_urlsafe(24)
        expires_at = int(time.time()) + 3600
        conn = get_db()
        try:
            conn.execute(
                """
                INSERT OR REPLACE INTO account_deletion_tokens (user_id, token_hash, expires_at)
                VALUES (?, ?, ?)
                """,
                (uid, _hash_token(token), expires_at),
            )
            conn.commit()
        finally:
            conn.close()

        try:
            send_email(
                user["email"],
                "Hnefatafl — account deletion confirmation",
                f"Use this token to confirm account deletion: {token}\nValid for 1 hour.",
            )
        except Exception:
            pass
        return jsonify({"ok": True})

    @bp.route("/api/auth/delete-account/check", methods=["GET"])
    def auth_delete_account_check():
        token = (request.args.get("token") or "").strip()
        if not token:
            return jsonify({"valid": False})
        conn = get_db()
        try:
            row = conn.execute(
                "SELECT expires_at FROM account_deletion_tokens WHERE token_hash = ?",
                (_hash_token(token),),
            ).fetchone()
        finally:
            conn.close()
        return jsonify({"valid": bool(row and int(row["expires_at"]) >= int(time.time()))})

    @bp.route("/api/auth/delete-account", methods=["POST"])
    def auth_delete_account():
        data = request.get_json(silent=True) or {}
        token = (data.get("token") or "").strip()
        uid = session.get("user_id")
        conn = get_db()
        try:
            if token:
                row = conn.execute(
                    "SELECT user_id, expires_at FROM account_deletion_tokens WHERE token_hash = ?",
                    (_hash_token(token),),
                ).fetchone()
                if not row or int(row["expires_at"]) < int(time.time()):
                    return jsonify({"error": "Invalid or expired token."}), 400
                target_uid = row["user_id"]
                conn.execute("DELETE FROM account_deletion_tokens WHERE token_hash = ?", (_hash_token(token),))
            else:
                if not uid:
                    return jsonify({"error": "Unauthorized"}), 401
                target_uid = uid

            conn.execute("DELETE FROM users WHERE id = ?", (target_uid,))
            conn.commit()
        finally:
            conn.close()
        if uid == target_uid:
            session.pop("user_id", None)
        return jsonify({"ok": True})

    @bp.route("/api/auth/forgot-password", methods=["POST"])
    def auth_forgot_password():
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        if not email:
            return jsonify({"error": "Email is required."}), 400
        conn = get_db()
        try:
            row = conn.execute("SELECT id FROM users WHERE lower(email) = ?", (email,)).fetchone()
            if row:
                token = secrets.token_urlsafe(24)
                expires_at = int(time.time()) + 3600
                conn.execute(
                    """
                    INSERT OR REPLACE INTO password_reset_tokens (user_id, token_hash, expires_at)
                    VALUES (?, ?, ?)
                    """,
                    (row["id"], _hash_token(token), expires_at),
                )
                conn.commit()
                try:
                    send_email(
                        email,
                        "Hnefatafl — password reset",
                        f"Your password reset token is: {token}\nValid for 1 hour.",
                    )
                except Exception:
                    pass
        finally:
            conn.close()
        return jsonify({"ok": True})

    @bp.route("/api/auth/reset-password", methods=["POST"])
    def auth_reset_password():
        data = request.get_json(silent=True) or {}
        token = (data.get("token") or "").strip()
        new_pw = data.get("newPassword") or ""
        if len(new_pw) < 6:
            return jsonify({"error": "Password must be at least 6 characters."}), 400

        conn = get_db()
        try:
            row = conn.execute(
                "SELECT user_id, expires_at FROM password_reset_tokens WHERE token_hash = ?",
                (_hash_token(token),),
            ).fetchone()
            if not row or int(row["expires_at"]) < int(time.time()):
                return jsonify({"error": "Invalid or expired token."}), 400
            conn.execute(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                (generate_password_hash(new_pw), row["user_id"]),
            )
            conn.execute(
                "DELETE FROM password_reset_tokens WHERE token_hash = ?",
                (_hash_token(token),),
            )
            conn.commit()
        finally:
            conn.close()
        return jsonify({"ok": True})


    @bp.route("/api/home", methods=["GET"])
    def home_summary():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"authenticated": False}), 200

        from datetime import date, datetime, timedelta

        conn = get_db()
        try:
            user_row = conn.execute(
                "SELECT * FROM users WHERE id = ?",
                (uid,),
            ).fetchone()
            if not user_row:
                return jsonify({"authenticated": False}), 200

            # Zjisti dostupné sloupce v tabulce games, ať to funguje i na starší/novější migraci
            game_cols = {
                r[1] for r in conn.execute("PRAGMA table_info(games)").fetchall()
            }
            user_col = "user_id" if "user_id" in game_cols else None
            date_col = "created_at" if "created_at" in game_cols else None
            rules_col = "rules" if "rules" in game_cols else None
            tc_col = "time_control" if "time_control" in game_cols else ("time_sec" if "time_sec" in game_cols else None)

            streak = 0
            top_variant = "copenhagen"
            time_controls = []

            if user_col and date_col:
                # 1) Streak: počet po sobě jdoucích dní (končících dneškem nebo včerejškem)
                date_rows = conn.execute(
                    f"SELECT DISTINCT substr({date_col}, 1, 10) AS d FROM games WHERE {user_col} = ? ORDER BY d DESC",
                    (uid,),
                ).fetchall()
                played_days = set()
                for r in date_rows:
                    if r["d"]:
                        try:
                            played_days.add(datetime.strptime(r["d"], "%Y-%m-%d").date())
                        except ValueError:
                            pass

                today = date.today()
                cursor = today if today in played_days else (today - timedelta(days=1))
                while cursor in played_days:
                    streak += 1
                    cursor -= timedelta(days=1)

            if user_col and rules_col:
                v_row = conn.execute(
                    f"SELECT {rules_col} AS v, COUNT(*) AS cnt FROM games WHERE {user_col} = ? GROUP BY {rules_col} ORDER BY cnt DESC LIMIT 1",
                    (uid,),
                ).fetchone()
                if v_row and v_row["v"]:
                    top_variant = str(v_row["v"])

            # ELO pro timecontroly (pokud tabulka time_control má, seskupíme počty; ELO je zatím uživatelovo hlavní ELO)
            default_tcs = ["Bullet", "Blitz", "Rapid", "Classical"]
            counts_by_tc = {tc: 0 for tc in default_tcs}
            if user_col and tc_col and rules_col:
                tc_rows = conn.execute(
                    f"SELECT {tc_col} AS tc, COUNT(*) AS cnt FROM games WHERE {user_col} = ? AND {rules_col} = ? GROUP BY {tc_col}",
                    (uid, top_variant),
                ).fetchall()
                for r in tc_rows:
                    raw = str(r["tc"] or "").strip()
                    if not raw:
                        continue
                    label = raw.capitalize()
                    if raw.isdigit():
                        sec = int(raw)
                        label = "Bullet" if sec <= 120 else "Blitz" if sec <= 300 else "Rapid" if sec <= 900 else "Classical"
                    counts_by_tc[label] = counts_by_tc.get(label, 0) + int(r["cnt"])

            for label in default_tcs:
                time_controls.append({
                    "label": label,
                    "elo": int(user_row["elo"]),
                    "games": counts_by_tc.get(label, 0),
                })

            return jsonify({
                "authenticated": True,
                "streak": streak,
                "topVariant": top_variant,
                "timeControls": time_controls,
                "puzzleElo": int(user_row["puzzle_elo"]) if "puzzle_elo" in user_row.keys() else 1200,
            })
        finally:
            conn.close()

    @bp.route("/api/friends", methods=["GET"])
    def friends_list():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"friends": [], "incoming": [], "outgoing": []})
        conn = get_db()
        try:
            rows = conn.execute(
                """
                SELECT f.user_id, f.friend_id, f.status, u.username, u.elo, u.avatar_url
                FROM friends f
                JOIN users u ON u.id = CASE WHEN f.user_id = ? THEN f.friend_id ELSE f.user_id END
                WHERE f.user_id = ? OR f.friend_id = ?
                """,
                (uid, uid, uid),
            ).fetchall()
        finally:
            conn.close()

        friends, incoming, outgoing = [], [], []
        seen_friends: set[int] = set()
        for r in rows:
            other_id = r["friend_id"] if r["user_id"] == uid else r["user_id"]
            item = {"id": other_id, "username": r["username"], "elo": r["elo"], "avatar_url": r["avatar_url"]}
            if r["status"] == "accepted":
                if other_id not in seen_friends:
                    seen_friends.add(other_id)
                    friends.append(item)
            elif r["friend_id"] == uid:
                incoming.append(item)
            else:
                outgoing.append(item)
        return jsonify({"friends": friends, "incoming": incoming, "outgoing": outgoing})

    @bp.route("/api/friends/add", methods=["POST"])
    def friends_add():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"error": "Unauthorized"}), 401
        username = (request.get_json(silent=True) or {}).get("username", "").strip()
        if not username:
            return jsonify({"error": "Username is required."}), 400

        conn = get_db()
        try:
            target = conn.execute(
                "SELECT id FROM users WHERE lower(username) = lower(?)", (username,)
            ).fetchone()
            if not target:
                return jsonify({"error": "User not found."}), 404
            target_id = target["id"]
            if target_id == uid:
                return jsonify({"error": "Cannot add yourself."}), 400
            conn.execute(
                """
                INSERT OR IGNORE INTO friends (user_id, friend_id, status)
                VALUES (?, ?, 'pending')
                """,
                (uid, target_id),
            )
            conn.commit()
        finally:
            conn.close()
        return jsonify({"ok": True})

    @bp.route("/api/friends/respond", methods=["POST"])
    def friends_respond():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"error": "Unauthorized"}), 401
        data = request.get_json(silent=True) or {}
        other_id = int(data.get("userId") or 0)
        accept = bool(data.get("accept", False))

        conn = get_db()
        try:
            if accept:
                conn.execute(
                    "UPDATE friends SET status = 'accepted' WHERE user_id = ? AND friend_id = ?",
                    (other_id, uid),
                )
            else:
                conn.execute(
                    "DELETE FROM friends WHERE user_id = ? AND friend_id = ?",
                    (other_id, uid),
                )
            conn.commit()
        finally:
            conn.close()
        return jsonify({"ok": True})

    @bp.route("/api/friends/remove", methods=["POST"])
    def friends_remove():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"error": "Unauthorized"}), 401
        other_id = int((request.get_json(silent=True) or {}).get("userId") or 0)
        conn = get_db()
        try:
            conn.execute(
                """
                DELETE FROM friends
                WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)
                """,
                (uid, other_id, other_id, uid),
            )
            conn.commit()
        finally:
            conn.close()
        return jsonify({"ok": True})

    @bp.route("/api/users/search", methods=["GET"])
    def api_users_search():
        q = (request.args.get("q") or "").strip()
        if not q:
            return jsonify({"users": []})
        conn = get_db()
        try:
            rows = conn.execute(
                """
                SELECT id, username, elo
                FROM users
                WHERE lower(username) LIKE lower(?)
                ORDER BY elo DESC
                LIMIT 20
                """,
                (f"%{q}%",),
            ).fetchall()
        finally:
            conn.close()
        return jsonify({"users": [{"id": r["id"], "username": r["username"], "elo": r["elo"]} for r in rows]})

    @bp.route("/api/users/<username>", methods=["GET"])
    def api_user_profile(username: str):
        conn = get_db()
        try:
            row = conn.execute(
                "SELECT id, username, elo, created_at FROM users WHERE lower(username) = lower(?)",
                (username,),
            ).fetchone()
        finally:
            conn.close()
        if not row:
            return jsonify({"error": "User not found"}), 404
        uid = row["id"]
        return jsonify(
            {
                "id": uid,
                "username": row["username"],
                "elo": row["elo"],
                "ratings": {
                    "unlimited": get_user_rating(uid, 0),
                    "blitz": get_user_rating(uid, 180),
                    "rapid": get_user_rating(uid, 300),
                    "classical": get_user_rating(uid, 600),
                },
                "createdAt": row["created_at"],
            }
        )

    return bp
