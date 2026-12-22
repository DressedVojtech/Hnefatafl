from typing import Any, Callable
from flask import request, session
from .invite_tokens import sign_invite, verify_invite
from flask_socketio import emit, join_room, leave_room


def register_socket_handlers(
    socketio: Any,
    *,
    waiting_queue: dict[tuple[str, bool, int], list[dict]],
    games: dict[str, dict],
    friend_invites: dict[str, dict],
    sid_to_room: dict[str, str],
    get_db: Callable[[], Any],
    get_user_dict: Callable[[int], dict | None],
    get_user_rating: Callable[[int, int], int],
    parse_engine_state: Callable[..., dict],
    update_elo: Callable[..., None],
    save_online_game: Callable[[dict, str, str], None],
    time_controls: list[int],
) -> None:
    user_sids: dict[int, set[str]] = {}

    def _player_descriptor_for_sid(sid: str, fallback_side: str) -> dict:
        uid = session.get("user_id")
        if uid:
            user = get_user_dict(uid)
            if user:
                return {
                    "user_id": uid,
                    "username": user["username"],
                    "elo": user.get("elo", 1200),
                    "sid": sid,
                }
        return {
            "user_id": None,
            "guest_id": session.get("guest_id"),
            "username": "Attackers" if fallback_side == "attackers" else "Defenders",
            "elo": 1200,
            "sid": sid,
        }

    def remove_from_queues(sid: str) -> None:
        for key in list(waiting_queue.keys()):
            waiting_queue[key] = [p for p in waiting_queue[key] if p.get("sid") != sid]
            if not waiting_queue[key]:
                del waiting_queue[key]

    def start_online_game(att: dict, dfn: dict, rules: str, is_rated: bool, time_sec: int) -> str:
        import uuid

        room_id = f"room-{uuid.uuid4().hex[:10]}"
        initial_state = parse_engine_state([], rules=rules)
        games[room_id] = {
            "room_id": room_id,
            "rules": rules,
            "is_rated": bool(is_rated),
            "time_sec": int(time_sec),
            "moves": [],
            "state": initial_state,
            "attackers": att,
            "defenders": dfn,
            "finished": False,
            "takeback_from": None,
            "rematch_from": None,
        }
        for side, p in (("attackers", att), ("defenders", dfn)):
            sid = p.get("sid")
            if sid:
                sid_to_room[sid] = room_id
                join_room(room_id, sid=sid)
                emit(
                    "match_found",
                    {
                        "room_id": room_id,
                        "side": side,
                        "rated": bool(is_rated),
                        "rules": rules,
                        "time_sec": int(time_sec),
                        "moves": [],
                        "state": initial_state,
                        "players": {
                            "attackers": {"username": att["username"], "elo": att["elo"]},
                            "defenders": {"username": dfn["username"], "elo": dfn["elo"]},
                        },
                    },
                    room=sid,
                )
        return room_id

    @socketio.on("register_user")
    def on_register_user():
        uid = session.get("user_id")
        if uid:
            user_sids.setdefault(int(uid), set()).add(request.sid)

    @socketio.on("find_match")
    def on_find_match(data):
        payload = data or {}
        rules = payload.get("rules", "copenhagen")
        rated = bool(payload.get("rated", False))
        time_sec = int(payload.get("time_sec", 0))
        if time_sec not in time_controls:
            time_sec = 0

        uid = session.get("user_id")
        if rated and not uid:
            emit("match_error", {"message": "Rated matches require being logged in."})
            return

        user = get_user_dict(uid) if uid else None
        elo = get_user_rating(uid, time_sec) if uid else 1200
        player = {
            "sid": request.sid,
            "user_id": uid,
            "username": user["username"] if user else "Guest",
            "elo": elo,
        }

        remove_from_queues(request.sid)
        key = (rules, rated, time_sec)
        queue = waiting_queue.setdefault(key, [])

        # Najdi nejbližšího soupeře podle ELO (nebo prvního v queue)
        best_idx = None
        best_diff = 10**9
        for idx, cand in enumerate(queue):
            if cand.get("sid") == request.sid:
                continue
            if rated and cand.get("user_id") == uid:
                continue
            diff = abs(int(cand.get("elo", 1200)) - int(elo))
            if diff < best_diff:
                best_diff = diff
                best_idx = idx

        if best_idx is not None:
            opponent = queue.pop(best_idx)
            if not queue:
                waiting_queue.pop(key, None)
            start_online_game(opponent, player, rules, rated, time_sec)
        else:
            queue.append(player)
            emit("waiting_for_match", {"rules": rules, "rated": rated, "time_sec": time_sec})

    @socketio.on("cancel_matchmaking")
    def on_cancel_matchmaking():
        remove_from_queues(request.sid)

    @socketio.on("online_move")
    def on_online_move(data):
        room_id = sid_to_room.get(request.sid)
        if not room_id or room_id not in games:
            return
        game = games[room_id]
        if game.get("finished"):
            return

        move = (data or {}).get("move", "").strip()
        if not move:
            return

        expected_side = game["state"].get("sideToMove", "attackers")
        player_side = "attackers" if game["attackers"].get("sid") == request.sid else "defenders"
        if player_side != expected_side:
            return

        legal = game["state"].get("legalMoves", [])
        if legal and move not in legal:
            emit("move_error", {"message": "Illegal move."})
            return

        next_moves = list(game["moves"]) + [move]
        next_state = parse_engine_state(next_moves, rules=game["rules"])
        game["moves"] = next_moves
        game["state"] = next_state
        game["takeback_from"] = None

        emit(
            "game_update",
            {
                "lastMove": move,
                "moves": next_moves,
                "state": next_state,
            },
            room=room_id,
        )

        result = next_state.get("result", "ongoing")
        if result in ("attackers_win", "defenders_win", "draw", "gameover"):
            game["finished"] = True
            winner = "attackers" if result == "attackers_win" else "defenders"
            reason = "The King has been captured." if result == "attackers_win" else "The King has escaped."
            if result == "draw":
                winner = "draw"
                reason = "Draw by repetition."
            save_online_game(game, winner, reason)
            emit("game_over", {"winner": winner, "reason": reason}, room=room_id)

    @socketio.on("offer_takeback")
    def on_offer_takeback():
        room_id = sid_to_room.get(request.sid)
        if not room_id or room_id not in games:
            return
        games[room_id]["takeback_from"] = request.sid
        emit("takeback_offered", {"from": request.sid}, room=room_id, include_self=False)

    @socketio.on("accept_takeback")
    def on_accept_takeback():
        room_id = sid_to_room.get(request.sid)
        if not room_id or room_id not in games:
            return
        game = games[room_id]
        if not game["moves"]:
            return
        next_moves = game["moves"][:-1]
        next_state = parse_engine_state(next_moves, rules=game["rules"])
        game["moves"] = next_moves
        game["state"] = next_state
        game["takeback_from"] = None
        emit("game_update", {"lastMove": "", "moves": next_moves, "state": next_state}, room=room_id)

    @socketio.on("offer_rematch")
    def on_offer_rematch():
        room_id = sid_to_room.get(request.sid)
        if not room_id or room_id not in games:
            return
        games[room_id]["rematch_from"] = request.sid
        emit("rematch_offered", {"from": request.sid}, room=room_id, include_self=False)

    @socketio.on("accept_rematch")
    def on_accept_rematch():
        room_id = sid_to_room.get(request.sid)
        if not room_id or room_id not in games:
            return
        old = games[room_id]
        att = dict(old["attackers"])
        dfn = dict(old["defenders"])
        att, dfn = dfn, att
        start_online_game(att, dfn, old["rules"], old["is_rated"], old["time_sec"])

    @socketio.on("online_resign")
    def on_online_resign():
        room_id = sid_to_room.get(request.sid)
        if not room_id or room_id not in games:
            return
        game = games[room_id]
        if game.get("finished"):
            return
        game["finished"] = True
        resigned_side = "attackers" if game["attackers"].get("sid") == request.sid else "defenders"
        winner = "defenders" if resigned_side == "attackers" else "attackers"
        reason = f"{resigned_side.capitalize()} resigned."
        save_online_game(game, winner, reason)
        emit("game_over", {"winner": winner, "reason": reason}, room=room_id)

    used_invite_jtis: set[str] = set()

    @socketio.on("create_friend_room")
    def on_create_friend_room(data):
        import uuid

        payload = data or {}
        code = uuid.uuid4().hex[:8]
        rules = payload.get("rules", "copenhagen")
        time_sec = int(payload.get("time_sec", 0))
        import random, secrets
        raw_side = payload.get("side", "attackers")
        if raw_side not in ("attackers", "defenders", "random"):
            raw_side = "attackers"
        side = random.choice(["attackers", "defenders"]) if raw_side == "random" else raw_side
        time_sec = max(0, time_sec)
        host = _player_descriptor_for_sid(request.sid, side)
        invite = {"code": code, "jti": secrets.token_urlsafe(12), "rules": rules, "time_sec": time_sec, "host_side": side, "raw_side": raw_side, "host": host}
        token = sign_invite(invite)
        friend_invites[code] = invite
        join_room(f"invite-{code}")
        emit(
            "friend_room_created",
            {
                "code": code,
                "token": token,
                "rules": rules,
                "time_sec": time_sec,
                "side": raw_side,
            },
        )

    @socketio.on("join_friend_room")
    def on_join_friend_room(data):
        code = (data or {}).get("code", "").strip()
        inv = friend_invites.get(code) if code else None
        if inv is None:
            try:
                inv = verify_invite(code)
            except ValueError as exc:
                emit("friend_room_error", {"message": str(exc)})
                return
        jti = inv.get("jti")
        if jti and jti in used_invite_jtis:
            emit("friend_room_error", {"message": "Invite link has already been used."})
            return
        h = inv["host"]
        gs = "defenders" if inv["host_side"] == "attackers" else "attackers"
        g = _player_descriptor_for_sid(request.sid, gs)
        if (h.get("user_id") and h["user_id"] == g.get("user_id")) or (h.get("guest_id") and h["guest_id"] == g.get("guest_id")) or (h.get("sid") and h["sid"] == g.get("sid")):
            emit("friend_room_error", {"message": "Cannot join your own invite link."})
            return
        if jti: used_invite_jtis.add(jti)
        live = friend_invites.pop(inv.get("code", ""), None)
        if live and live.get("host"): h = live["host"]
        att, dfn = (h, g) if inv["host_side"] == "attackers" else (g, h)
        start_online_game(att, dfn, inv["rules"], False, inv["time_sec"])

    pending_challenges: dict[str, dict] = {}

    def _player_for_user(uid: int, sid: str, fb: str) -> dict:
        u = get_user_dict(int(uid))
        if u:
            return {"user_id": int(uid), "username": u["username"], "elo": u.get("elo", 1200), "sid": sid}
        return _player_descriptor_for_sid(sid, fb)

    def _are_friends(u1: int, u2: int) -> bool:
        conn = get_db()
        try:
            r = conn.execute("SELECT 1 FROM friends WHERE status='accepted' AND ((user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?))", (u1, u2, u2, u1)).fetchone()
            return r is not None
        finally:
            conn.close()

    @socketio.on("get_online_friends")
    def on_get_online_friends():
        uid = session.get("user_id")
        if not uid:
            emit("online_friends", {"user_ids": []})
            return
        conn = get_db()
        try:
            rows = conn.execute("SELECT CASE WHEN user_id=? THEN friend_id ELSE user_id END FROM friends WHERE status='accepted' AND (user_id=? OR friend_id=?)", (int(uid), int(uid), int(uid))).fetchall()
        finally:
            conn.close()
        emit("online_friends", {"user_ids": [int(r[0]) for r in rows if user_sids.get(int(r[0]))]})

    @socketio.on("challenge_friend")
    def on_challenge_friend(data):
        import random, secrets
        pl = data or {}
        c_uid = session.get("user_id")
        if not c_uid:
            emit("friend_challenge_error", {"message": "Sign in first to challenge a friend."})
            return
        try:
            t_uid = int(pl.get("target_user_id"))
        except (TypeError, ValueError):
            emit("friend_challenge_error", {"message": "Invalid friend."})
            return
        c_uid = int(c_uid)
        if t_uid == c_uid or not _are_friends(c_uid, t_uid):
            emit("friend_challenge_error", {"message": "You can only challenge accepted friends."})
            return
        t_sids = list(user_sids.get(t_uid, set()))
        if not t_sids:
            emit("friend_challenge_error", {"message": "This friend is not currently online."})
            return
        ch_u = get_user_dict(c_uid)
        tgt_u = get_user_dict(t_uid)
        if not ch_u or not tgt_u:
            return
        for old_id, old in list(pending_challenges.items()):
            if old["from_sid"] == request.sid:
                pending_challenges.pop(old_id, None)
                for osid in list(user_sids.get(old["to_user_id"], set())):
                    emit("friend_challenge_closed", {"challenge_id": old_id}, room=osid)
        raw_side = pl.get("side", "random")
        if raw_side not in ("attackers", "defenders", "random"):
            raw_side = "random"
        from_side = random.choice(["attackers", "defenders"]) if raw_side == "random" else raw_side
        rules = pl.get("rules", "copenhagen")
        time_sec = max(0, int(pl.get("time_sec", 0)))
        cid = secrets.token_urlsafe(10)
        pending_challenges[cid] = {"id": cid, "from_user_id": c_uid, "from_sid": request.sid, "from_username": ch_u["username"], "to_user_id": t_uid, "rules": rules, "time_sec": time_sec, "from_side": from_side, "raw_side": raw_side}
        user_sids.setdefault(c_uid, set()).add(request.sid)
        emit("friend_challenge_sent", {"challenge_id": cid, "target_username": tgt_u["username"], "rules": rules, "time_sec": time_sec})
        for sid in t_sids:
            emit("incoming_friend_challenge", {"challenge_id": cid, "from_user_id": c_uid, "from_username": ch_u["username"], "rules": rules, "time_sec": time_sec, "challenger_side": raw_side}, room=sid)

    @socketio.on("accept_friend_challenge")
    def on_accept_friend_challenge(data):
        my_uid = session.get("user_id")
        cid = ((data or {}).get("challenge_id") or "").strip()
        ch = pending_challenges.get(cid)
        if not my_uid or not ch or ch["to_user_id"] != int(my_uid):
            emit("friend_challenge_error", {"challenge_id": cid,
                  "message": "Challenge is no longer available."})
            return
        pending_challenges.pop(cid, None)
        for sid in list(user_sids.get(int(my_uid), set())):
            emit("friend_challenge_closed", {"challenge_id": cid}, room=sid)
        if ch["from_sid"] not in user_sids.get(ch["from_user_id"], set()):
            emit("friend_challenge_error", {"challenge_id": cid,
                  "message": "Challenger disconnected."})
            return
        opp = "defenders" if ch["from_side"] == "attackers" else "attackers"
        p1 = _player_for_user(ch["from_user_id"], ch["from_sid"], ch["from_side"])
        p2 = _player_for_user(int(my_uid), request.sid, opp)
        att, dfn = (p1, p2) if ch["from_side"] == "attackers" else (p2, p1)
        start_online_game(att, dfn, ch["rules"], False, ch["time_sec"])

    @socketio.on("decline_friend_challenge")
    def on_decline_friend_challenge(data):
        my_uid = session.get("user_id")
        cid = ((data or {}).get("challenge_id") or "").strip()
        ch = pending_challenges.get(cid)
        if not my_uid or not ch or ch["to_user_id"] != int(my_uid):
            return
        pending_challenges.pop(cid, None)
        me = get_user_dict(int(my_uid))
        for sid in list(user_sids.get(int(my_uid), set())):
            emit("friend_challenge_closed", {"challenge_id": cid}, room=sid)
        msg = {"challenge_id": cid,
               "by_username": me["username"] if me else "Opponent"}
        emit("friend_challenge_declined", msg, room=ch["from_sid"])

    @socketio.on("cancel_friend_challenge")
    def on_cancel_friend_challenge(data):
        cid = ((data or {}).get("challenge_id") or "").strip()
        ch = pending_challenges.get(cid)
        if not ch or ch["from_sid"] != request.sid:
            return
        pending_challenges.pop(cid, None)
        for sid in list(user_sids.get(ch["to_user_id"], set())):
            emit("friend_challenge_closed", {"challenge_id": cid}, room=sid)

    @socketio.on("disconnect")
    def on_disconnect():
        sid = request.sid
        remove_from_queues(sid)
        for cid, ch in list(pending_challenges.items()):
            if ch["from_sid"] == sid:
                pending_challenges.pop(cid, None)
                for ts in list(user_sids.get(ch["to_user_id"], set())):
                    emit("friend_challenge_closed", {"challenge_id": cid}, room=ts)
        for uid, sids in list(user_sids.items()):
            sids.discard(sid)
            if not sids:
                user_sids.pop(uid, None)
        room_id = sid_to_room.pop(sid, None)
        if room_id and room_id in games:
            game = games[room_id]
            if not game.get("finished"):
                game["finished"] = True
                resigned_side = "attackers" if game["attackers"].get("sid") == sid else "defenders"
                winner = "defenders" if resigned_side == "attackers" else "attackers"
                reason = f"{resigned_side.capitalize()} disconnected."
                save_online_game(game, winner, reason)
                emit("game_over", {"winner": winner, "reason": reason}, room=room_id)
        leave_room(room_id or sid)
