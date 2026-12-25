import json
from flask import Blueprint, jsonify, request, session
from .db import get_db, ensure_puzzles_tables

SEED_PUZZLES = [
    {
        "rules": "copenhagen",
        "title": "Opening Pressure",
        "theme": "capture",
        "rating": 1100,
        "description": "Find the strongest attacking reply after defenders advance early.",
        "initial_moves": ["d1-d4", "f4-d4"],
        "solution_moves": ["e1-e3"],
    },
    {
        "rules": "copenhagen",
        "title": "Center Control",
        "theme": "positioning",
        "rating": 1150,
        "description": "Seize key central control as attackers.",
        "initial_moves": ["a4-c4", "e5-e4"],
        "solution_moves": ["d1-d3"],
    },
    {
        "rules": "copenhagen",
        "title": "Guard the Flank",
        "theme": "defense",
        "rating": 1200,
        "description": "Defend actively against an early wing push.",
        "initial_moves": ["h1-h4"],
        "solution_moves": ["g5-g3"],
    },
]


def _seed_if_empty():
    ensure_puzzles_tables()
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
                    SELECT p.id, p.rules, p.initial_moves, p.rating, p.theme, p.title, p.description,
                           json_array_length(p.solution_moves) AS solution_length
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
                    SELECT p.id, p.rules, p.initial_moves, p.rating, p.theme, p.title, p.description,
                           json_array_length(p.solution_moves) AS solution_length
                    FROM puzzles p
                    {"WHERE " + " AND ".join(where) if where else ""}
                    ORDER BY RANDOM()
                    LIMIT 1
                """
                row = conn.execute(sql, params).fetchone()

            if not row and exclude_id:
                # Pokud zbyl jen jeden puzzle, vrať ho znovu
                row = conn.execute(
                    """
                    SELECT id, rules, initial_moves, rating, theme, title, description,
                           json_array_length(solution_moves) AS solution_length
                    FROM puzzles
                    ORDER BY RANDOM()
                    LIMIT 1
                    """
                ).fetchone()

            if not row:
                return jsonify({"error": "No puzzles available"}), 404

            return jsonify({
                "id": row["id"],
                "rules": row["rules"],
                "initialMoves": json.loads(row["initial_moves"]),
                "rating": row["rating"],
                "theme": row["theme"],
                "title": row["title"],
                "description": row["description"],
                "solutionLength": row["solution_length"] or 1,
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
            sol = json.loads(row["solution_moves"])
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
                "SELECT solution_moves FROM puzzles WHERE id = ?",
                (puzzle_id,),
            ).fetchone()
            if not row:
                return jsonify({"error": "Puzzle not found"}), 404

            sol = json.loads(row["solution_moves"])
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
                    conn.commit()
                    return jsonify({"status": "solved"})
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
                conn.commit()
                return jsonify({"status": "wrong"})

    return bp
