#include "ai/Search.hpp"
#include "ai/Evaluator.hpp"
#include <algorithm>
#include <chrono>
#include <cstdlib>
#include <random>

namespace hnefatafl {

namespace {
constexpr int DR[4] = {-1, 1, 0, 0};
constexpr int DC[4] = {0, 0, -1, 1};
} // namespace

Search::Search() : tt_(64) {}

int Search::generateMovesToBuffer(const Board& board, Move* buffer) const {
    if (board.result() != GameResult::Ongoing) {
        return 0;
    }

    int count = 0;
    Side side = board.sideToMove();
    int totalCells = board.cells();

    for (Square sq = 0; sq < totalCells; ++sq) {
        Piece p = board.at(sq);
        if (p == Piece::Empty || pieceSide(p) != side) {
            continue;
        }

        bool isKing = (p == Piece::King);
        int r = board.row(sq);
        int c = board.col(sq);

        for (int d = 0; d < 4; ++d) {
            int nr = r + DR[d];
            int nc = c + DC[d];

            while (board.inBounds(nr, nc)) {
                Square target = board.toSquare(nr, nc);
                if (board.at(target) != Piece::Empty) {
                    break;
                }

                if (isKing || !board.isRestricted(target)) {
                    buffer[count++] = Move{sq, target};
                    if (count >= MAX_MOVES) return count;
                }

                nr += DR[d];
                nc += DC[d];
            }
        }
    }

    return count;
}

void Search::orderMoves(const Board& board, Move* moves, int count, int ply, const Move& ttMove) const {
    Square kingSq = board.kingSquare();
    int kr = (kingSq != INVALID_SQUARE) ? board.row(kingSq) : 5;
    int kc = (kingSq != INVALID_SQUARE) ? board.col(kingSq) : 5;

    std::array<int, MAX_MOVES> scores{};
    for (int i = 0; i < count; ++i) {
        const Move& m = moves[i];
        int s = 0;

        if (ttMove.isValid() && m == ttMove) {
            s = 1000000;
        } else if (board.isCorner(m.to) && board.at(m.from) == Piece::King) {
            s = 900000;
        } else if (m == killerMoves_[ply][0]) {
            s = 80000;
        } else if (m == killerMoves_[ply][1]) {
            s = 70000;
        } else {
            s = history_[m.from][m.to];
            Piece moved = board.at(m.from);
            if (moved == Piece::King) s += 300;
            if (moved == Piece::Attacker && kingSq != INVALID_SQUARE) {
                int tr = board.row(m.to);
                int tc = board.col(m.to);
                int last = board.size() - 1;
                if ((tr == 0 || tr == last) && (tc <= 3 || tc >= last - 3)) s += 80;
                else if ((tc == 0 || tc == last) && (tr <= 3 || tr >= last - 3)) s += 80;
                int dist = std::abs(tr - kr) + std::abs(tc - kc);
                s += (20 - dist) * 2;
            }
        }
        scores[i] = s;
    }

    for (int i = 1; i < count; ++i) {
        Move m = moves[i];
        int sc = scores[i];
        int j = i - 1;
        while (j >= 0 && scores[j] < sc) {
            moves[j + 1] = moves[j];
            scores[j + 1] = scores[j];
            --j;
        }
        moves[j + 1] = m;
        scores[j + 1] = sc;
    }
}

int Search::negamax(Board& board, int depth, int alpha, int beta, int ply) {
    ++nodes_;
    pvLength_[ply] = ply;

    if (ply >= MAX_PLY - 1) {
        return Evaluator::evaluate(board);
    }

    GameResult res = board.result();
    if (res == GameResult::Draw) {
        return 0;
    }
    if (res != GameResult::Ongoing) {
        int score = Evaluator::evaluate(board);
        if (score > 0) return score - ply;
        if (score < 0) return score + ply;
        return 0;
    }

    int origAlpha = alpha;
    Move ttMove{};
    TTEntry ttEntry;
    if (tt_.probe(board.hash(), ttEntry)) {
        ttMove = ttEntry.bestMove;
        if (ttEntry.depth >= depth) {
            ++ttHits_;
            constexpr int MATE_BOUND = Evaluator::WIN_SCORE - MAX_PLY;
            int ttScore = ttEntry.score;
            if (ttScore > MATE_BOUND) ttScore -= ply;
            else if (ttScore < -MATE_BOUND) ttScore += ply;
            if (ttEntry.flag == TTFlag::Exact) {
                return ttScore;
            }
            if (ttEntry.flag == TTFlag::LowerBound && ttScore > alpha) {
                alpha = ttScore;
            } else if (ttEntry.flag == TTFlag::UpperBound && ttScore < beta) {
                beta = ttScore;
            }
            if (alpha >= beta) {
                return ttScore;
            }
        }
    }

    if (depth == 0) {
        return Evaluator::evaluate(board);
    }

    Move* moves = moveBuffers_[ply].data();
    int count = generateMovesToBuffer(board, moves);
    if (count == 0) {
        return -Evaluator::WIN_SCORE + ply;
    }

    orderMoves(board, moves, count, ply, ttMove);

    int bestScore = -Evaluator::INF;
    Move bestMove{};

    for (int i = 0; i < count; ++i) {
        const Move& move = moves[i];
        UndoInfo undo = board.makeMove(move);
        int score = -negamax(board, depth - 1, -beta, -alpha, ply + 1);
        board.unmakeMove(move, undo);

        if (score > bestScore) {
            bestScore = score;
            bestMove = move;

            pvTable_[ply][ply] = move;
            for (int next = ply + 1; next < pvLength_[ply + 1]; ++next) {
                pvTable_[ply][next] = pvTable_[ply + 1][next];
            }
            pvLength_[ply] = pvLength_[ply + 1];
        }

        if (score > alpha) {
            alpha = score;
            history_[move.from][move.to] += depth * depth;
        }
        if (alpha >= beta) {
            if (!(killerMoves_[ply][0] == move)) {
                killerMoves_[ply][1] = killerMoves_[ply][0];
                killerMoves_[ply][0] = move;
            }
            break;
        }
    }

    TTFlag flag = TTFlag::Exact;
    if (bestScore <= origAlpha) {
        flag = TTFlag::UpperBound;
    } else if (bestScore >= beta) {
        flag = TTFlag::LowerBound;
    }
    constexpr int MATE_BOUND = Evaluator::WIN_SCORE - MAX_PLY;
    int storeScore = bestScore;
    if (storeScore > MATE_BOUND) storeScore += ply;
    else if (storeScore < -MATE_BOUND) storeScore -= ply;
    tt_.store(board.hash(), depth, storeScore, flag, bestMove);

    return bestScore;
}

SearchResult Search::findBestMove(Board& board, int maxDepth, int noise) {
    using Clock = std::chrono::steady_clock;
    auto start = Clock::now();

    SearchResult result;
    nodes_ = 0;
    ttHits_ = 0;
    for (auto& row : history_) row.fill(0);
    for (auto& row : killerMoves_) row = {Move{}, Move{}};

    for (int depth = 1; depth <= maxDepth; ++depth) {
        int score = negamax(board, depth, -Evaluator::INF, Evaluator::INF, 0);

        result.score = score;
        result.depthReached = depth;
        result.pv.clear();
        for (int i = 0; i < pvLength_[0]; ++i) {
            result.pv.push_back(pvTable_[0][i]);
        }
        if (!result.pv.empty()) {
            result.bestMove = result.pv[0];
        }
    }

    // Apply root-level noise for varied Bot vs Bot games / adjustable ELO
    if (noise > 0 && board.result() == GameResult::Ongoing) {
        static thread_local std::mt19937 rng(std::random_device{}());
        std::uniform_int_distribution<int> dist(-noise, noise);

        Move* moves = moveBuffers_[0].data();
        int count = generateMovesToBuffer(board, moves);
        if (count > 0) {
            Move ttMove = result.bestMove;
            orderMoves(board, moves, count, 0, ttMove);

            int bestNoisy = -Evaluator::INF;
            int bestTrueScore = result.score;
            Move chosen = result.bestMove;

            for (int i = 0; i < count; ++i) {
                const Move& move = moves[i];
                UndoInfo undo = board.makeMove(move);
                int trueScore = -negamax(board, std::max(0, maxDepth - 1), -Evaluator::INF, Evaluator::INF, 1);
                board.unmakeMove(move, undo);

                int noisyScore = trueScore + dist(rng);
                if (noisyScore > bestNoisy) {
                    bestNoisy = noisyScore;
                    bestTrueScore = trueScore;
                    chosen = move;
                }
            }

            result.bestMove = chosen;
            result.score = bestTrueScore;
            result.pv = {chosen};
        }
    }

    auto end = Clock::now();
    result.nodes = nodes_;
    result.ttHits = ttHits_;
    result.elapsedMs = std::chrono::duration_cast<std::chrono::milliseconds>(end - start).count();
    return result;
}

} // namespace hnefatafl
