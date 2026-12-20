#include "ai/Evaluator.hpp"
#include <algorithm>
#include <cstdlib>

namespace hnefatafl {

namespace {
constexpr int DR[4] = {-1, 1, 0, 0};
constexpr int DC[4] = {0, 0, -1, 1};

constexpr int DEFENDER_VALUE = 200;
constexpr int ATTACKER_VALUE = 100;
constexpr int CORNER_DIST_BONUS = 25;
constexpr int KING_SURROUND_PENALTY = 140;
constexpr int KING_DIRECT_CORNER_BONUS = 15000;
constexpr int KING_OPEN_EDGE_BONUS = 3500;
constexpr int KING_FORK_BONUS = 25000;
constexpr int ATTACKER_CORNER_GUARD_BONUS = 35;
constexpr int ATTACKER_PRESSURE_BONUS = 6; // bonus for attackers closing in on the king
constexpr int MOBILITY_BONUS = 2;          // small bonus per available orthogonal step
} // namespace

int Evaluator::evaluate(const Board& board) {
    GameResult res = board.result();
    if (res == GameResult::DefendersWin) {
        return (board.sideToMove() == Side::Defenders) ? WIN_SCORE : -WIN_SCORE;
    }
    if (res == GameResult::AttackersWin) {
        return (board.sideToMove() == Side::Attackers) ? WIN_SCORE : -WIN_SCORE;
    }
    if (res == GameResult::Draw) {
        return 0;
    }

    int score = 0; // Defenders' perspective
    int attackers = 0;
    int defenders = 0;
    int attackerMobility = 0;
    int defenderMobility = 0;
    int size = board.size();
    int last = size - 1;
    int totalCells = board.cells();

    Square kingSq = board.kingSquare();
    int kr = (kingSq != INVALID_SQUARE) ? board.row(kingSq) : size / 2;
    int kc = (kingSq != INVALID_SQUARE) ? board.col(kingSq) : size / 2;

    for (Square sq = 0; sq < totalCells; ++sq) {
        Piece p = board.at(sq);
        if (p == Piece::Empty) continue;

        int r = board.row(sq);
        int c = board.col(sq);

        // Quick mobility estimate (number of empty adjacent orthogonal squares)
        int mob = 0;
        for (int d = 0; d < 4; ++d) {
            int nr = r + DR[d];
            int nc = c + DC[d];
            if (board.inBounds(nr, nc) && board.at(board.toSquare(nr, nc)) == Piece::Empty) {
                ++mob;
            }
        }

        if (p == Piece::Attacker) {
            ++attackers;
            attackerMobility += mob;

            // Theory bonus: attackers guarding the 2-step approach squares around corners
            bool nearCorner = ((r <= 2 || r >= last - 2) && (c <= 2 || c >= last - 2));
            if (nearCorner) {
                score -= ATTACKER_CORNER_GUARD_BONUS;
            }

            // Pressure bonus: pull attackers closer to the king instead of shuffling on the edge
            if (kingSq != INVALID_SQUARE) {
                int distToKing = std::abs(r - kr) + std::abs(c - kc);
                score -= (2 * last - distToKing) * ATTACKER_PRESSURE_BONUS;
            }
        } else {
            if (p == Piece::Defender) ++defenders;
            defenderMobility += mob;
        }
    }

    // 1. Material balance
    score += defenders * DEFENDER_VALUE - attackers * ATTACKER_VALUE;

    // 2. Mobility balance (encourages active play and avoids sterile shuffling)
    score += (defenderMobility - attackerMobility) * MOBILITY_BONUS;

    if (kingSq != INVALID_SQUARE) {
        // 3. Manhattan distance from the king to the nearest corner
        int d1 = kr + kc;
        int d2 = kr + (last - kc);
        int d3 = (last - kr) + kc;
        int d4 = (last - kr) + (last - kc);
        int minCornerDist = std::min({d1, d2, d3, d4});
        score += (2 * last - minCornerDist) * CORNER_DIST_BONUS;

        // 4. King threat: count hostile adjacent squares
        int adjacentHostiles = 0;
        for (int d = 0; d < 4; ++d) {
            int nr = kr + DR[d];
            int nc = kc + DC[d];
            if (!board.inBounds(nr, nc)) continue;

            Square adj = board.toSquare(nr, nc);
            Piece ap = board.at(adj);
            if (ap == Piece::Attacker || board.isCorner(adj) ||
                (board.isThrone(adj) && ap == Piece::Empty && board.rules().throneHostileToKing)) {
                ++adjacentHostiles;
            }
        }
        score -= adjacentHostiles * KING_SURROUND_PENALTY;

        // 5. Escape threat detection (direct corner path + clear edge lines / forks)
        auto isClearLine = [&](int r1, int c1, int r2, int c2) {
            int dr = (r2 > r1) ? 1 : (r2 < r1 ? -1 : 0);
            int dc = (c2 > c1) ? 1 : (c2 < c1 ? -1 : 0);
            int r = r1 + dr;
            int c = c1 + dc;
            while (r != r2 || c != c2) {
                if (board.at(board.toSquare(r, c)) != Piece::Empty) return false;
                r += dr;
                c += dc;
            }
            return board.at(board.toSquare(r2, c2)) == Piece::Empty;
        };

        int directCornerThreats = 0;
        int edgeEscapeThreats = 0;

        for (int d = 0; d < 4; ++d) {
            int r = kr + DR[d];
            int c = kc + DC[d];
            bool clearToEdge = false;
            int edgeR = kr;
            int edgeC = kc;

            while (board.inBounds(r, c)) {
                Square sq = board.toSquare(r, c);
                if (board.at(sq) != Piece::Empty) break;

                if (board.isCorner(sq)) {
                    ++directCornerThreats;
                    clearToEdge = false;
                    break;
                }

                if (r == 0 || r == last || c == 0 || c == last) {
                    clearToEdge = true;
                    edgeR = r;
                    edgeC = c;
                    break;
                }
                r += DR[d];
                c += DC[d];
            }

            if (clearToEdge) {
                if (edgeR == 0 || edgeR == last) {
                    if (isClearLine(edgeR, edgeC, edgeR, 0) || isClearLine(edgeR, edgeC, edgeR, last)) {
                        ++edgeEscapeThreats;
                    }
                } else if (edgeC == 0 || edgeC == last) {
                    if (isClearLine(edgeR, edgeC, 0, edgeC) || isClearLine(edgeR, edgeC, last, edgeC)) {
                        ++edgeEscapeThreats;
                    }
                }
            }
        }

        if (directCornerThreats >= 2) {
            score += KING_FORK_BONUS;
        } else if (directCornerThreats == 1) {
            score += KING_DIRECT_CORNER_BONUS;
        } else if (edgeEscapeThreats >= 2) {
            score += KING_FORK_BONUS;
        } else if (edgeEscapeThreats == 1) {
            score += KING_OPEN_EDGE_BONUS;
        }
    }

    return (board.sideToMove() == Side::Defenders) ? score : -score;
}

} // namespace hnefatafl
