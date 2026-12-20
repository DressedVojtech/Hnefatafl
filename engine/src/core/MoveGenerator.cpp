#include "core/MoveGenerator.hpp"

namespace hnefatafl {

namespace {
constexpr int DR[4] = {-1, 1, 0, 0};
constexpr int DC[4] = {0, 0, -1, 1};
} // namespace

std::vector<Move> MoveGenerator::generateLegalMoves(const Board& board) {
    std::vector<Move> moves;
    if (board.result() != GameResult::Ongoing) {
        return moves;
    }

    moves.reserve(128);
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
                    break; // path is blocked
                }

                // Regular pieces may pass through an empty throne, but cannot stop on throne or corners
                if (isKing || !board.isRestricted(target)) {
                    moves.push_back(Move{sq, target});
                }

                nr += DR[d];
                nc += DC[d];
            }
        }
    }

    return moves;
}

} // namespace hnefatafl