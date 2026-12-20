#ifndef HNEFATAFL_AI_SEARCH_HPP
#define HNEFATAFL_AI_SEARCH_HPP

#include "ai/TranspositionTable.hpp"
#include "core/Board.hpp"
#include "core/Types.hpp"
#include <array>
#include <cstdint>
#include <vector>

namespace hnefatafl {

struct SearchResult {
    Move bestMove;
    int score = 0;
    std::vector<Move> pv;
    uint64_t nodes = 0;
    uint64_t ttHits = 0;
    int depthReached = 0;
    int64_t elapsedMs = 0;
};

class Search {
public:
    static constexpr int MAX_PLY = 64;
    static constexpr int MAX_MOVES = 256;

    Search();

    void clearTT() { tt_.clear(); }
    SearchResult findBestMove(Board& board, int maxDepth, int noise = 0);

private:
    TranspositionTable tt_;
    uint64_t nodes_ = 0;
    uint64_t ttHits_ = 0;

    // Pre-allocated move buffers and PV table (zero heap allocations during search)
    std::array<std::array<Move, MAX_MOVES>, MAX_PLY> moveBuffers_{};
    std::array<std::array<Move, MAX_PLY>, MAX_PLY> pvTable_{};
    std::array<int, MAX_PLY> pvLength_{};

    // Killer moves and history heuristic for move ordering
    std::array<std::array<Move, 2>, MAX_PLY> killerMoves_{};
    std::array<std::array<int, MAX_CELLS>, MAX_CELLS> history_{};

    int negamax(Board& board, int depth, int alpha, int beta, int ply);
    int generateMovesToBuffer(const Board& board, Move* buffer) const;
    void orderMoves(const Board& board, Move* moves, int count, int ply, const Move& ttMove) const;
};

} // namespace hnefatafl

#endif // HNEFATAFL_AI_SEARCH_HPP
