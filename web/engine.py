import os
import subprocess

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENGINE_PATH = os.environ.get("ENGINE_PATH", os.path.join(BASE_DIR, "build", "hnefatafl_engine"))

try:
    from web.bot_weakener import weaken_bot_move_choice as _weaken_bot_move_choice
except Exception:
    try:
        from bot_weakener import weaken_bot_move_choice as _weaken_bot_move_choice
    except Exception:
        _weaken_bot_move_choice = None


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


def parse_single_block(lines: list[str], rules: object = None) -> dict:
    board_rows: list[list[str]] = []
    side_to_move = "attackers"
    legal_moves: list[str] = []
    eval_score = 0
    best_move: str | None = None
    pv: list[str] = []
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
            elif "result draw" in line:
                result = "draw"
            elif "game over" in line and result == "ongoing":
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

    resolved_best = best_move
    if (
        _weaken_bot_move_choice is not None
        and isinstance(rules, dict)
        and rules.get("bot_elo") is not None
        and int(rules.get("bot_elo", 1200)) <= 500
    ):
        resolved_best = _weaken_bot_move_choice(
            int(rules.get("bot_elo", 1200)),
            best_move,
            [best_move] if best_move else [],
        )

    return {
        "board": board_rows,
        "sideToMove": side_to_move,
        "legalMoves": legal_moves,
        "evalScore": eval_score,
        "bestMove": resolved_best,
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
    return parse_single_block(output.strip().splitlines(), rules=rules)
