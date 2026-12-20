#ifndef HNEFATAFL_CORE_TYPES_HPP
#define HNEFATAFL_CORE_TYPES_HPP

#include <array>
#include <cstdint>
#include <string>

namespace hnefatafl {

using Square = int8_t;
constexpr Square INVALID_SQUARE = -1;
constexpr int MAX_BOARD_SIZE = 11;
constexpr int MAX_CELLS = MAX_BOARD_SIZE * MAX_BOARD_SIZE;

enum class Piece : uint8_t {
    Empty = 0,
    Attacker = 1,
    Defender = 2,
    King = 3
};

enum class Side : uint8_t {
    Attackers = 0,
    Defenders = 1
};

enum class GameResult : uint8_t {
    Ongoing = 0,
    AttackersWin = 1,
    DefendersWin = 2,
    Draw = 3
};

constexpr Side opposite(Side s) {
    return (s == Side::Attackers) ? Side::Defenders : Side::Attackers;
}

constexpr Side pieceSide(Piece p) {
    return (p == Piece::Attacker) ? Side::Attackers : Side::Defenders;
}

struct Move {
    Square from = INVALID_SQUARE;
    Square to = INVALID_SQUARE;

    bool operator==(const Move& other) const = default;
    bool isValid() const { return from != INVALID_SQUARE && to != INVALID_SQUARE; }

    // Convert move to standard algebraic-like notation, e.g. "d1-d4"
    std::string toString(int boardSize = 11) const {
        if (!isValid()) return "none";
        int r1 = from / boardSize;
        int c1 = from % boardSize;
        int r2 = to / boardSize;
        int c2 = to % boardSize;

        std::string res;
        res += static_cast<char>('a' + c1);
        res += std::to_string(boardSize - r1);
        res += '-';
        res += static_cast<char>('a' + c2);
        res += std::to_string(boardSize - r2);
        return res;
    }
};

struct CapturedPiece {
    Square sq = INVALID_SQUARE;
    Piece piece = Piece::Empty;
};

struct UndoInfo {
    Piece movedPiece = Piece::Empty;
    Square prevKingSquare = INVALID_SQUARE;
    uint8_t capturedCount = 0;
    std::array<CapturedPiece, 4> captured{};
    GameResult prevResult = GameResult::Ongoing;
    uint64_t prevHash = 0;
};

} // namespace hnefatafl

#endif // HNEFATAFL_CORE_TYPES_HPP