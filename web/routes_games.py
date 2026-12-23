import json
from typing import Any, Callable
from flask import Blueprint, jsonify, request, session


def create_games_blueprint(
    *,
    get_db: Callable[[], Any],
    parse_engine_state: Callable[..., dict],
    save_game_record: Callable[..., str],
    ensure_games_columns: Callable[[], None],
    format_moves_pgn: Callable[[list[str], str, str, str, str], str],
    get_user_dict: Callable[[int], dict | None],
) -> Blueprint:
    bp = Blueprint("games_api", __name__)

    @bp.route("/api/state", methods=["POST"])
    def api_state():
        data = request.get_json(silent=True) or {}
        moves = data.get("moves") or []
        rules = data.get("rules", "copenhagen")
        custom_rules = data.get("customRules")
        state = parse_engine_state(moves, rules=rules, custom_rules=custom_rules)
        return jsonify(state)

    @bp.route("/api/analyze", methods=["POST"])
    def api_analyze():
        data = request.get_json(silent=True) or {}
        moves = data.get("moves") or []
        rules = data.get("rules", "copenhagen")
        custom_rules = data.get("customRules")
        depth = data.get("depth", 3)
        state = parse_engine_state(moves, rules=rules, custom_rules=custom_rules, depth=depth)
        return jsonify(state)

    @bp.route("/api/review", methods=["POST"])
    def api_review():
        data = request.get_json(silent=True) or {}
        moves = data.get("moves") or []
        rules = data.get("rules", "copenhagen")
        custom_rules = data.get("customRules")
        skeleton = bool(data.get("skeleton", False))
        if skeleton:
            positions = [parse_engine_state([], rules=rules, custom_rules=custom_rules, depth=None)]
            for i in range(1, len(moves) + 1):
                positions.append(
                    parse_engine_state(moves[:i], rules=rules, custom_rules=custom_rules, depth=None)
                )
            return jsonify({"positions": positions})
        try:
            depth = max(1, min(5, int(data.get("depth", 5))))
        except (TypeError, ValueError):
            depth = 5

        positions = [parse_engine_state([], rules=rules, custom_rules=custom_rules, depth=depth)]
        for i in range(1, len(moves) + 1):
            positions.append(
                parse_engine_state(moves[:i], rules=rules, custom_rules=custom_rules, depth=depth)
            )
        return jsonify({"positions": positions})

    @bp.route("/api/games", methods=["POST"])
    def api_save_game():
        data = request.get_json(silent=True) or {}
        uid = session.get("user_id")
        moves_list = data.get("moves") or []
        rules = data.get("rules", "copenhagen")
        result = data.get("result", "gameover")
        att_name = data.get("attackersName") or data.get("attackers_name") or "Attackers"
        def_name = data.get("defendersName") or data.get("defenders_name") or "Defenders"
        pgn = data.get("pgn") or format_moves_pgn(moves_list, rules, att_name, def_name, result)

        game_uid = save_game_record(
            user_id=uid,
            game_uid=data.get("gameUid") or data.get("game_uid"),
            rules=rules,
            time_sec=int(data.get("timeSec") or data.get("time_sec") or 0),
            is_rated=bool(data.get("rated") if "rated" in data else data.get("is_rated", False)),
            mode=data.get("mode", "local"),
            side=data.get("side"),
            opponent_name=data.get("opponentName") or data.get("opponent_name"),
            opponent_elo=data.get("opponentElo") if "opponentElo" in data else data.get("opponent_elo"),
            attackers_name=att_name,
            defenders_name=def_name,
            attackers_elo=data.get("attackersElo") if "attackersElo" in data else data.get("attackers_elo"),
            defenders_elo=data.get("defendersElo") if "defendersElo" in data else data.get("defenders_elo"),
            result=result,
            reason=data.get("reason"),
            moves_list=moves_list,
            pgn=pgn,
        )
        return jsonify({"ok": True, "gameId": game_uid})

    @bp.route("/api/games/history", methods=["GET"])
    def api_games_history():
        uid = session.get("user_id")
        if not uid:
            return jsonify({"games": []})
        ensure_games_columns()
        conn = get_db()
        try:
            rows = conn.execute(
                """
                SELECT COALESCE(game_uid, id) AS game_uid, rules, time_sec, is_rated, mode, side,
                       opponent_name, opponent_elo, attackers_name, defenders_name,
                       attackers_elo, defenders_elo, result, reason,
                       COALESCE(moves_json, moves) AS moves_json, created_at
                FROM games
                WHERE user_id = ? OR owner_id = ? OR attackers_id = ? OR defenders_id = ?
                ORDER BY created_at DESC
                LIMIT 100
                """,
                (uid, uid, uid, uid),
            ).fetchall()
        finally:
            conn.close()

        items = []
        for r in rows:
            try:
                moves_list = json.loads(r["moves_json"] or "[]")
            except Exception:
                moves_list = []
            items.append(
                {
                    "id": r["game_uid"],
                    "rules": r["rules"],
                    "timeSec": r["time_sec"],
                    "time_sec": r["time_sec"],
                    "rated": bool(r["is_rated"]),
                    "is_rated": bool(r["is_rated"]),
                    "mode": r["mode"],
                    "side": r["side"],
                    "opponentName": r["opponent_name"],
                    "opponent_name": r["opponent_name"],
                    "opponentElo": r["opponent_elo"],
                    "opponent_elo": r["opponent_elo"],
                    "attackersName": r["attackers_name"],
                    "attackers_name": r["attackers_name"],
                    "defendersName": r["defenders_name"],
                    "defenders_name": r["defenders_name"],
                    "attackersElo": r["attackers_elo"],
                    "attackers_elo": r["attackers_elo"],
                    "defendersElo": r["defenders_elo"],
                    "defenders_elo": r["defenders_elo"],
                    "result": r["result"],
                    "reason": r["reason"],
                    "moves": moves_list,
                    "createdAt": r["created_at"],
                    "created_at": r["created_at"],
                }
            )
        return jsonify({"games": items})

    @bp.route("/api/games/<game_id>", methods=["GET"])
    def api_game_detail(game_id: str):
        ensure_games_columns()
        conn = get_db()
        try:
            row = conn.execute(
                """
                SELECT game_uid, user_id, rules, time_sec, is_rated, mode, side,
                       opponent_name, opponent_elo, attackers_name, defenders_name,
                       attackers_elo, defenders_elo, result, reason, moves_json, pgn, created_at
                FROM games
                WHERE game_uid = ?
                """,
                (game_id,),
            ).fetchone()
        finally:
            conn.close()

        if not row:
            return jsonify({"error": "Game not found"}), 404

        try:
            moves_list = json.loads(row["moves_json"] or "[]")
        except Exception:
            moves_list = []

        owner = get_user_dict(row["user_id"]) if row["user_id"] else None
        return jsonify(
            {
                "id": row["game_uid"],
                "ownerUsername": owner["username"] if owner else None,
                "rules": row["rules"],
                "timeSec": row["time_sec"],
                "rated": bool(row["is_rated"]),
                "mode": row["mode"],
                "side": row["side"],
                "opponentName": row["opponent_name"],
                "opponentElo": row["opponent_elo"],
                "attackersName": row["attackers_name"],
                "defendersName": row["defenders_name"],
                "attackersElo": row["attackers_elo"],
                "defenders_elo": row["defenders_elo"],
                "result": row["result"],
                "reason": row["reason"],
                "moves": moves_list,
                "pgn": row["pgn"],
                "createdAt": row["created_at"],
            }
        )

    return bp
