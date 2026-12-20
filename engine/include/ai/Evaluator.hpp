#ifndef HNEFATAFL_AI_EVALUATOR_HPP
#define HNEFATAFL_AI_EVALUATOR_HPP

#include "core/Board.hpp"

namespace hnefatafl {

class Evaluator {
public:
    static constexpr int INF = 1000000;
    static constexpr int WIN_SCORE = 100000;

    // Returns static evaluation score from the perspective of the side to move.
    // Positive = good for current player, Negative = bad for current player.
    static int evaluate(const Board& board);
};

} // namespace hnefatafl

#endif // HNEFATAFL_AI_EVALUATOR_HPP