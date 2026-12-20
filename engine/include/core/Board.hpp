#ifndef HNEFATAFL_CORE_BOARD_HPP
#define HNEFATAFL_CORE_BOARD_HPP

#include "core/Rules.hpp"
#include "core/Types.hpp"
#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace hnefatafl {

class Board {
public:
    explicit Board(const RuleSet& rules = RuleSet::copenhagen());

    void reset();
    const RuleSet& rules() const { return rules_; }
    int size() const { return rules_.boardSize; }
    int cells() const { return rules_.boardSize * rules_.boardSize; }

    Side sideToMove() const { return side_; }
    Square kingSquare() const { return kingSq_; }
    GameResult result() const { return result_; }
    uint64_t hash() const { return hash_; }

    Piece at(Square sq) const { return grid_[sq]; }
    Piece at(int r, int c) const { return grid_[r * rules_.boardSize + c]; }

    Square toSquare(int r, int c) const { return static_cast<Square>(r * rules_.boardSize + c); }
    int row(Square sq) const { return sq / rules_.boardSize; }
    int col(Square sq) const { return sq % rules_.boardSize; }
    bool inBounds(int r, int c) const {
        return r >= 0 && r < rules_.boardSize && c >= 0 && c < rules_.boardSize;
    }

    bool isCorner(Square sq) const;
    bool isThrone(Square sq) const;
    bool isRestricted(Square sq) const { return isCorner(sq) || isThrone(sq); }

    bool isThreefoldRepetition() const;
    int repetitionCount() const;

    UndoInfo makeMove(const Move& move);
    void unmakeMove(const Move& move, const UndoInfo& undo);

    std::string toAscii() const;

private:
    RuleSet rules_;
    std::array<Piece, MAX_CELLS> grid_{};
    Side side_ = Side::Attackers;
    Square kingSq_ = INVALID_SQUARE;
    GameResult result_ = GameResult::Ongoing;
    uint64_t hash_ = 0;
    std::vector<uint64_t> history_;

    bool isHostileFor(Square sq, Side victimSide, bool victimIsKing) const;
    void resolveCaptures(Square movedTo, Side moverSide, UndoInfo& undo);
    bool isKingCaptured() const;
    uint64_t computeFullHash() const;

    static void initZobrist();
};

} // namespace hnefatafl

#endif // HNEFATAFL_CORE_BOARD_HPP