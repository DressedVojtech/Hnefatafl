PROVISIONAL_GAMES_THRESHOLD = 10


def get_k_factor(games_played: int) -> int:
    """Vyšší K-factor pro nové hráče (provisional rating), aby rychle našli svou úroveň."""
    if games_played < 5:
        return 128
    if games_played < PROVISIONAL_GAMES_THRESHOLD:
        return 64
    return 32


def is_provisional(games_played: int) -> bool:
    return games_played < PROVISIONAL_GAMES_THRESHOLD


def format_elo(rating: int | float, games_played: int) -> str:
    val = round(rating)
    return f"{val}?" if is_provisional(games_played) else str(val)


def calculate_new_elo(
    rating_a: float,
    games_a: int,
    rating_b: float,
    games_b: int,
    score_a: float,
) -> tuple[int, int]:
    """
    score_a: 1.0 (výhra A), 0.5 (remíza), 0.0 (prohra A)
    Vrací (new_rating_a, new_rating_b).
    """
    expected_a = 1.0 / (1.0 + 10.0 ** ((rating_b - rating_a) / 400.0))
    expected_b = 1.0 - expected_a

    k_a = get_k_factor(games_a)
    k_b = get_k_factor(games_b)

    new_a = max(100, round(rating_a + k_a * (score_a - expected_a)))
    new_b = max(100, round(rating_b + k_b * ((1.0 - score_a) - expected_b)))
    return new_a, new_b
