import random
from typing import Callable, List, Optional, Sequence, TypeVar

T = TypeVar("T")


def choose_bot_move(
    elo: int,
    legal_moves: Sequence[T],
    score_move: Optional[Callable[[T], float]] = None,
    rng: Optional[random.Random] = None,
) -> T:
    """Selects a bot move scaled by ELO, intentionally weakening ~400 ELO bots."""
    if not legal_moves:
        raise ValueError("legal_moves must not be empty")

    r = rng or random
    moves: List[T] = list(legal_moves)

    if elo <= 500:
        # ~400 ELO: mostly random blunders, rarely takes the top-scored move.
        if score_move is None or r.random() < 0.85:
            return r.choice(moves)
        scored = sorted(moves, key=score_move)
        pool = scored[: max(1, len(scored) // 3)]
        return r.choice(pool)

    if score_move is None:
        return r.choice(moves)

    scored = sorted(moves, key=score_move, reverse=True)
    if elo <= 900:
        return r.choice(scored[: max(1, len(scored) // 2)])
    return scored[0]
