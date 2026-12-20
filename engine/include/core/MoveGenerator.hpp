#ifndef HNEFATAFL_CORE_MOVE_GENERATOR_HPP
#define HNEFATAFL_CORE_MOVE_GENERATOR_HPP

#include "core/Board.hpp"
#include "core/Types.hpp"
#include <vector>

namespace hnefatafl {

class MoveGenerator {
public:
    static std::vector<Move> generateLegalMoves(const Board& board);
};

} // namespace hnefatafl

#endif // HNEFATAFL_CORE_MOVE_GENERATOR_HPP