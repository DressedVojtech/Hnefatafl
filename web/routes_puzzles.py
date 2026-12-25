import json
from flask import Blueprint, jsonify, request, session
from .db import get_db, ensure_puzzles_tables, ensure_puzzle_elo_column

SEED_PUZZLES = [
    {
        "rules": "copenhagen",
        "title": "Opening Pressure",
        "theme": "capture",
        "rating": 1100,
        "description": "Advance from the bottom row to pressure the defenders.",
        "initial_moves": ["d1-d4"],
        "solution_moves": ["f4-d4"],
    },
    {
        "rules": "copenhagen",
        "title": "Center Control",
        "theme": "positioning",
        "rating": 1150,
        "description": "Open a line on the left flank as attackers.",
        "initial_moves": ["a4-c4", "e5-e4"],
        "solution_moves": ["d1-d3"],
    },
    {
        "rules": "copenhagen",
        "title": "Flank Response",
        "theme": "defense",
        "rating": 1200,
        "description": "Reposition your defender to contest the wing.",
        "initial_moves": ["h1-h4"],
        "solution_moves": ["g5-g3"],
    },
]



def _parse_sq(sq: str, size: int):
    files = "abcdefghijk"
    c = files.index(sq[0])
    r = size - int(sq[1:])
    return r, c


def _fmt_sq(r: int, c: int, size: int):
    files = "abcdefghijk"
    return f"{files[c]}{size - r}"


def _d4_transforms(r: int, c: int, size: int):
    m = size - 1
    return [
        (r, c),
        (c, m - r),
        (m - r, m - c),
        (m - c, r),
        (r, m - c),
        (m - r, c),
        (c, r),
        (m - c, m - r),
    ]


def _moves_match(expected, move: str, size: int = 11) -> bool:
    """Uzná přesnou shodu, seznam alternativ i symetrické D4 tahy."""
    if isinstance(expected, list):
        return any(_moves_match(e, move, size) for e in expected)
    if _moves_match(expected, move):
        return True
    try:
        ef, et = expected.split("-")
        mf, mt = move.split("-")
        ef_r, ef_c = _parse_sq(ef, size)
        et_r, et_c = _parse_sq(et, size)
        mf_r, mf_c = _parse_sq(mf, size)
        mt_r, mt_c = _parse_sq(mt, size)
        for (f_t, t_t) in zip(_d4_transforms(ef_r, ef_c, size), _d4_transforms(et_r, et_c, size)):
            if f_t == (mf_r, mf_c) and t_t == (mt_r, mt_c):
                return True
    except Exception:
        pass
    return False


def _seed_if_empty():
    ensure_puzzles_tables()
    ensure_puzzle_elo_column()
    with get_db() as conn:
        cnt = conn.execute("SELECT COUNT(*) FROM puzzles").fetchone()[0]
        if cnt == 0:
            for p in SEED_PUZZLES:
                conn.execute(
                    """
                    INSERT INTO puzzles (rules, initial_moves, solution_moves, rating, theme, title, description)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        p["rules"],
                        json.dumps(p["initial_moves"]),
                        json.dumps(p["solution_moves"]),
                        p["rating"],
                        p["theme"],
                        p["title"],
                        p["description"],
                    ),
                )
            conn.commit()


def _update_puzzle_elo(conn, uid: int, puzzle_rating: int, solved: bool):
    if not uid:
        return None, 0
    row = conn.execute("SELECT puzzle_elo FROM users WHERE id = ?", (uid,)).fetchone()
    if not row:
        return None, 0
    current = int(row["puzzle_elo"] if row["puzzle_elo"] is not None else 1200)
    expected = 1.0 / (1.0 + 10.0 ** ((puzzle_rating - current) / 400.0))
    score = 1.0 if solved else 0.0
    k = 24
    new_elo = max(100, round(current + k * (score - expected)))
    delta = new_elo - current
    conn.execute("UPDATE users SET puzzle_elo = ? WHERE id = ?", (new_elo, uid))
    return new_elo, delta


def create_puzzles_blueprint():
    bp = Blueprint("puzzles", __name__)
    _seed_if_empty()

    @bp.route("/api/puzzles/next", methods=["GET"])
    def next_puzzle():
        _seed_if_empty()
        uid = session.get("user_id")
        rules = request.args.get("rules", "").strip()
        exclude_id = request.args.get("exclude", type=int)

        with get_db() as conn:
            params = []
            where = []
            if rules:
                where.append("p.rules = ?")
                params.append(rules)
            if exclude_id:
                where.append("p.id != ?")
                params.append(exclude_id)

            if uid:
                sql = f"""
                    SELECT p.id, p.rules, p.initial_moves, p.solution_moves, p.rating, p.theme, p.title, p.description
                    FROM puzzles p
                    LEFT JOIN puzzle_attempts pa
                      ON pa.puzzle_id = p.id AND pa.user_id = ? AND pa.solved = 1
                    {"WHERE " + " AND ".join(where) if where else ""}
                    ORDER BY (pa.id IS NOT NULL) ASC, RANDOM()
                    LIMIT 1
                """
                row = conn.execute(sql, [uid] + params).fetchone()
            else:
                sql = f"""
                    SELECT p.id, p.rules, p.initial_moves, p.solution_moves, p.rating, p.theme, p.title, p.description
                    FROM puzzles p
                    {"WHERE " + " AND ".join(where) if where else ""}
                    ORDER BY RANDOM()
                    LIMIT 1
                """
                row = conn.execute(sql, params).fetchone()

            if not row and exclude_id:
                row = conn.execute(
                    """
                    SELECT id, rules, initial_moves, solution_moves, rating, theme, title, description
                    FROM puzzles
                    ORDER BY RANDOM()
                    LIMIT 1
                    """
                ).fetchone()

            if not row:
                return jsonify({"error": "No puzzles available"}), 404

            sol = json.loads(row["solution_moves"] or "[]")
            user_puzzle_elo = 1200
            if uid:
                u = conn.execute("SELECT puzzle_elo FROM users WHERE id = ?", (uid,)).fetchone()
                if u and u["puzzle_elo"] is not None:
                    user_puzzle_elo = int(u["puzzle_elo"])

            return jsonify({
                "id": row["id"],
                "rules": row["rules"],
                "initialMoves": json.loads(row["initial_moves"] or "[]"),
                "rating": row["rating"],
                "theme": row["theme"],
                "title": row["title"],
                "description": row["description"],
                "solutionLength": len(sol) or 1,
                "userPuzzleElo": user_puzzle_elo,
            })

    @bp.route("/api/puzzles/<int:puzzle_id>/hint", methods=["GET"])
    def puzzle_hint(puzzle_id: int):
        step = request.args.get("step", default=0, type=int)
        with get_db() as conn:
            row = conn.execute(
                "SELECT solution_moves FROM puzzles WHERE id = ?",
                (puzzle_id,),
            ).fetchone()
            if not row:
                return jsonify({"error": "Puzzle not found"}), 404
            sol = json.loads(row["solution_moves"] or "[]")
            if 0 <= step < len(sol):
                mv = sol[step]
                return jsonify({"fromSquare": mv.split("-")[0]})
            return jsonify({"fromSquare": None})

    @bp.route("/api/puzzles/<int:puzzle_id>/check", methods=["POST"])
    def check_puzzle_move(puzzle_id: int):
        data = request.get_json(silent=True) or {}
        move = str(data.get("move", "")).strip()
        step = int(data.get("step", 0))
        uid = session.get("user_id")

        with get_db() as conn:
            row = conn.execute(
                "SELECT solution_moves, rating FROM puzzles WHERE id = ?",
                (puzzle_id,),
            ).fetchone()
            if not row:
                return jsonify({"error": "Puzzle not found"}), 404

            sol = json.loads(row["solution_moves"] or "[]")
            p_rating = int(row["rating"] or 1200)
            if step < 0 or step >= len(sol):
                return jsonify({"status": "solved"})

            expected = sol[step]
            if move == expected:
                next_step = step + 1
                if next_step >= len(sol):
                    conn.execute(
                        "INSERT INTO puzzle_attempts (user_id, puzzle_id, solved, attempts) VALUES (?, ?, 1, 1)",
                        (uid, puzzle_id),
                    )
                    new_elo, delta = _update_puzzle_elo(conn, uid, p_rating, True)
                    conn.commit()
                    return jsonify({
                        "status": "solved",
                        "newPuzzleElo": new_elo,
                        "eloDelta": delta,
                    })
                reply = sol[next_step]
                return jsonify({
                    "status": "continue",
                    "replyMove": reply,
                    "nextStep": next_step + 1,
                })
            else:
                conn.execute(
                    "INSERT INTO puzzle_attempts (user_id, puzzle_id, solved, attempts) VALUES (?, ?, 0, 1)",
                    (uid, puzzle_id),
                )
                new_elo, delta = _update_puzzle_elo(conn, uid, p_rating, False)
                conn.commit()
                return jsonify({
                    "status": "wrong",
                    "newPuzzleElo": new_elo,
                    "eloDelta": delta,
                })

    return bp
