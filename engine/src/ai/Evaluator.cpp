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
constexpr int KING_OPEN_EDGE_BONUS = 4500;
constexpr int KING_FORK_BONUS = 25000;
constexpr int KING_DISCOVERED_CORNER_BONUS = 1200;
constexpr int KING_DISCOVERED_EDGE_BONUS = 500;
constexpr int ATTACKER_CORNER_GUARD_BONUS = 45;
constexpr int UNGUARDED_CORNER_LANE_PENALTY = 160;
constexpr int OPEN_CORNER_PENALTY = 200;
constexpr int ATTACKER_PRESSURE_BONUS = 2; // kept modest so attackers don't desert corners
constexpr int MOBILITY_BONUS = 2;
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
    int half = size / 2;
    int totalCells = board.cells();

    Square kingSq = board.kingSquare();
    int kr = (kingSq != INVALID_SQUARE) ? board.row(kingSq) : size / 2;
    int kc = (kingSq != INVALID_SQUARE) ? board.col(kingSq) : size / 2;

    for (Square sq = 0; sq < totalCells; ++sq) {
        Piece p = board.at(sq);
        if (p == Piece::Empty) continue;

        int r = board.row(sq);
        int c = board.col(sq);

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

            bool nearCorner = ((r <= 2 || r >= last - 2) && (c <= 2 || c >= last - 2));
            if (nearCorner) {
                score -= ATTACKER_CORNER_GUARD_BONUS;
            }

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

    // 2. Mobility balance
    score += (defenderMobility - attackerMobility) * MOBILITY_BONUS;

    // 3. Corner edge-lane guarding (discourage abandoning corner lanes for minor captures)
    int laneLen = std::max(2, half - 1);
    const int corners[4][4] = {
        {0, 0, 1, 1},
        {0, last, 1, -1},
        {last, 0, -1, 1},
        {last, last, -1, -1},
    };
    for (int i = 0; i < 4; ++i) {
        int cr = corners[i][0];
        int cc = corners[i][1];
        int dr = corners[i][2];
        int dc = corners[i][3];

        bool horizGuarded = false;
        bool vertGuarded = false;
        for (int step = 1; step <= laneLen; ++step) {
            if (board.at(board.toSquare(cr, cc + step * dc)) == Piece::Attacker) {
                horizGuarded = true;
            }
            if (board.at(board.toSquare(cr + step * dr, cc)) == Piece::Attacker) {
                vertGuarded = true;
            }
        }
        if (!horizGuarded) score += UNGUARDED_CORNER_LANE_PENALTY;
        if (!vertGuarded) score += UNGUARDED_CORNER_LANE_PENALTY;
        if (!horizGuarded && !vertGuarded) score += OPEN_CORNER_PENALTY;
    }

    if (kingSq != INVALID_SQUARE) {
        // 4. Manhattan distance from the king to the nearest corner
        int d1 = kr + kc;
        int d2 = kr + (last - kc);
        int d3 = (last - kr) + kc;
        int d4 = (last - kr) + (last - kc);
        int minCornerDist = std::min({d1, d2, d3, d4});
        score += (2 * last - minCornerDist) * CORNER_DIST_BONUS;

        // 5. King threat: count hostile adjacent squares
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

        // 6. Escape threat detection (direct, edge forks, and 1-blocker discovered threats)
        // Returns: 2 = completely clear, 1 = blocked by 1 friendly defender, 0 = blocked
        auto edgeLineStatus = [&](int r1, int c1, int r2, int c2) -> int {
            if (r1 == r2 && c1 == c2) return 0;
            int dr = (r2 > r1) ? 1 : (r2 < r1 ? -1 : 0);
            int dc = (c2 > c1) ? 1 : (c2 < c1 ? -1 : 0);
            int friendly = 0;
            int r = r1 + dr;
            int c = c1 + dc;
            while (r != r2 || c != c2) {
                Piece p = board.at(board.toSquare(r, c));
                if (p == Piece::Attacker) return 0;
                if (p == Piece::Defender) {
                    ++friendly;
                    if (friendly > 1) return 0;
                }
                r += dr;
                c += dc;
            }
            if (board.at(board.toSquare(r2, c2)) != Piece::Empty) return 0;
            return (friendly == 0) ? 2 : 1;
        };

        int directCornerThreats = 0;
        int edgeEscapeThreats = 0;
        int discoveredCornerThreats = 0;
        int discoveredEdgeThreats = 0;

        auto checkEdgeTargets = [&](int edgeR, int edgeC, int friendlyOnRay) {
            auto handleCorner = [&](int tr, int tc) {
                int lane = edgeLineStatus(edgeR, edgeC, tr, tc);
                if (lane == 0) return;
                if (friendlyOnRay == 0 && lane == 2) {
                    ++edgeEscapeThreats;
                } else if (friendlyOnRay + (lane == 1 ? 1 : 0) == 1) {
                    ++discoveredEdgeThreats;
                }
            };
            if (edgeR == 0 || edgeR == last) {
                handleCorner(edgeR, 0);
                handleCorner(edgeR, last);
            } else if (edgeC == 0 || edgeC == last) {
                handleCorner(0, edgeC);
                handleCorner(last, edgeC);
            }
        };

        for (int d = 0; d < 4; ++d) {
            int r = kr + DR[d];
            int c = kc + DC[d];
            int friendlyOnRay = 0;

            while (board.inBounds(r, c)) {
                Square sq = board.toSquare(r, c);
                Piece p = board.at(sq);
                if (p == Piece::Attacker) break;

                if (p == Piece::Defender) {
                    ++friendlyOnRay;
                    if (friendlyOnRay > 1) break;
                    if (r == 0 || r == last || c == 0 || c == last) {
                        checkEdgeTargets(r, c, friendlyOnRay);
                        break;
                    }
                    r += DR[d];
                    c += DC[d];
                    continue;
                }

                if (board.isCorner(sq)) {
                    if (friendlyOnRay == 0) ++directCornerThreats;
                    else ++discoveredCornerThreats;
                    break;
                }

                if (r == 0 || r == last || c == 0 || c == last) {
                    checkEdgeTargets(r, c, friendlyOnRay);
                    break;
                }
                r += DR[d];
                c += DC[d];
            }
        }

        if (directCornerThreats >= 2) {
            score += KING_FORK_BONUS;
        } else if (directCornerThreats == 1 && edgeEscapeThreats >= 1) {
            score += KING_FORK_BONUS - 2000;
        } else if (directCornerThreats == 1) {
            score += KING_DIRECT_CORNER_BONUS;
        } else if (edgeEscapeThreats >= 2) {
            score += KING_FORK_BONUS - 1000;
        } else if (edgeEscapeThreats == 1) {
            score += KING_OPEN_EDGE_BONUS;
        } else if (discoveredCornerThreats >= 2) {
            score += KING_DISCOVERED_CORNER_BONUS * 2;
        } else if (discoveredCornerThreats == 1) {
            score += KING_DISCOVERED_CORNER_BONUS;
        } else if (discoveredEdgeThreats >= 1) {
            score += KING_DISCOVERED_EDGE_BONUS * std::min(2, discoveredEdgeThreats);
        }
    }

    return (board.sideToMove() == Side::Defenders) ? score : -score;
}

} // namespace hnefatafl
