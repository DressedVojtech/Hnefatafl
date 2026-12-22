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
            user_sids.setdefault(uid, set()).add(request.sid)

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

    @socketio.on("challenge_friend")
    def on_challenge_friend(data):
        payload = data or {}
        target_uid = payload.get("target_user_id")
        challenger_uid = session.get("user_id")
        if not target_uid or not challenger_uid:
            return
        challenger = get_user_dict(challenger_uid)
        if not challenger:
            return
        for sid in list(user_sids.get(int(target_uid), set())):
            emit(
                "incoming_friend_challenge",
                {
                    "from_user_id": challenger_uid,
                    "from_username": challenger["username"],
                    "rules": payload.get("rules", "copenhagen"),
                    "time_sec": int(payload.get("time_sec", 0)),
                },
                room=sid,
            )

    @socketio.on("accept_friend_challenge")
    def on_accept_friend_challenge(data):
        payload = data or {}
        from_uid = payload.get("from_user_id")
        my_uid = session.get("user_id")
        if not from_uid or not my_uid:
            return
        sids = list(user_sids.get(int(from_uid), set()))
        if not sids:
            return
        p1 = _player_descriptor_for_sid(sids[0], "attackers")
        p2 = _player_descriptor_for_sid(request.sid, "defenders")
        start_online_game(
            p1,
            p2,
            payload.get("rules", "copenhagen"),
            False,
            int(payload.get("time_sec", 0)),
        )

    @socketio.on("disconnect")
    def on_disconnect():
        sid = request.sid
        remove_from_queues(sid)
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
