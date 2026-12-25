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
app.config["SESSION_COOKIE_SAMESITE"] = os.environ.get("SESSION_COOKIE_SAMESITE", "None")
app.config["SESSION_COOKIE_SECURE"] = os.environ.get("SESSION_COOKIE_SECURE", "true").lower() == "true"
from datetime import timedelta
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=30)
ALLOWED_ORIGINS = {"https://localhost", "capacitor://localhost", "http://localhost", "http://localhost:5173"}
socketio = SocketIO(app, cors_allowed_origins=list(ALLOWED_ORIGINS) + ["https://hnefatafl.valhalla-server.org"])

@app.after_request
def _add_cors_headers(response):
    origin = request.headers.get("Origin")
    if origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
    return response

@app.before_request
def _handle_options():
    if request.method == "OPTIONS" and request.path.startswith("/api/"):
        return app.make_response(("", 204))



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









































# --- REST API ---

@app.route("/")
def index():
    return send_from_directory(app.static_folder, "index.html")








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










from .routes_games import create_games_blueprint

app.register_blueprint(
    create_games_blueprint(
        get_db=get_db,
        parse_engine_state=parse_engine_state,
        save_game_record=save_game_record,
        ensure_games_columns=_ensure_games_columns,
        format_moves_pgn=format_moves_pgn,
        get_user_dict=get_user_dict,
    )
)


from .routes_auth import create_auth_blueprint
from .routes_puzzles import create_puzzles_blueprint
app.register_blueprint(create_puzzles_blueprint())

app.register_blueprint(
    create_auth_blueprint(
        get_db=get_db,
        send_email=send_email,
        ensure_user_ratings=ensure_user_ratings,
        ensure_user_mode_ratings=ensure_user_mode_ratings,
        get_user_dict=get_user_dict,
        get_user_rating=get_user_rating,
    )
)

if __name__ == "__main__":
    socketio.run(app, host="0.0.0.0", port=5000, debug=False, allow_unsafe_werkzeug=True)


user_id_to_sid = {}






