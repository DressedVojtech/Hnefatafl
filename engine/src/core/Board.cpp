#include "core/Board.hpp"
#include <cstdlib>
#include <queue>
#include <random>
#include <sstream>
#include <vector>

namespace hnefatafl {

namespace {
constexpr int DR[4] = {-1, 1, 0, 0};
constexpr int DC[4] = {0, 0, -1, 1};

bool g_zobristInitialized = false;
uint64_t g_pieceKeys[4][MAX_CELLS];
uint64_t g_sideKey = 0;
} // namespace

void Board::initZobrist() {
    if (g_zobristInitialized) return;
    std::mt19937_64 rng(0x9E3779B97F4A7C15ULL);
    for (int p = 0; p < 4; ++p) {
        for (int sq = 0; sq < MAX_CELLS; ++sq) {
            g_pieceKeys[p][sq] = rng();
        }
    }
    g_sideKey = rng();
    g_zobristInitialized = true;
}

Board::Board(const RuleSet& rules) : rules_(rules) {
    initZobrist();
    reset();
}

uint64_t Board::computeFullHash() const {
    uint64_t h = 0;
    int total = cells();
    for (int sq = 0; sq < total; ++sq) {
        Piece p = grid_[sq];
        if (p != Piece::Empty) {
            h ^= g_pieceKeys[static_cast<int>(p)][sq];
        }
    }
    if (side_ == Side::Defenders) {
        h ^= g_sideKey;
    }
    return h;
}

void Board::reset() {
    grid_.fill(Piece::Empty);
    side_ = Side::Attackers;
    result_ = GameResult::Ongoing;
    kingSq_ = INVALID_SQUARE;
    history_.clear();

    auto loadLayout = [&](const char** layout, int sz) {
        for (int r = 0; r < sz; ++r) {
            for (int c = 0; c < sz; ++c) {
                Square sq = toSquare(r, c);
                switch (layout[r][c]) {
                    case 'X': grid_[sq] = Piece::Attacker; break;
                    case 'O': grid_[sq] = Piece::Defender; break;
                    case 'K':
                        grid_[sq] = Piece::King;
                        kingSq_ = sq;
                        break;
                    default:  grid_[sq] = Piece::Empty; break;
                }
            }
        }
    };

    if (rules_.boardSize == 7) {
        const char* brandubhLayout[7] = {
            "...X...",
            "...X...",
            "...O...",
            "XXOK OXX",
            "...O...",
            "...X...",
            "...X..."
        };
        const char* fixedBrandubh[7] = {
            "...X...",
            "...X...",
            "...O...",
            "XXOKOXX",
            "...O...",
            "...X...",
            "...X..."
        };
        (void)brandubhLayout;
        loadLayout(fixedBrandubh, 7);
    } else if (rules_.boardSize == 9) {
        const char* tablutLayout[9] = {
            "...XXX...",
            "....X....",
            "....O....",
            "X...O...X",
            "XXOOKOOXX",
            "X...O...X",
            "....O....",
            "....X....",
            "...XXX..."
        };
        loadLayout(tablutLayout, 9);
    } else if (rules_.boardSize == 11) {
        if (rules_.name == "tawlbwrdd") {
            const char* tawlbwrddLayout[11] = {
                "....XXX....",
                "....X.X....",
                ".....X.....",
                ".....O.....",
                "XX..OOO..XX",
                "X.X.OK O.X.X",
                "XX..OOO..XX",
                ".....O.....",
                ".....X.....",
                "....X.X....",
                "....XXX...."
            };
            const char* fixedTawlbwrdd[11] = {
                "....XXX....",
                "....X.X....",
                ".....X.....",
                ".....O.....",
                "XX..OOO..XX",
                "X.X.OKO.X.X",
                "XX..OOO..XX",
                ".....O.....",
                ".....X.....",
                "....X.X....",
                "....XXX...."
            };
            (void)tawlbwrddLayout;
            loadLayout(fixedTawlbwrdd, 11);
        } else {
            const char* standardLayout[11] = {
                "...XXXXX...",
                ".....X.....",
                "...........",
                "X....O....X",
                "X...OOO...X",
                "XX.OOKOO.XX",
                "X...OOO...X",
                "X....O....X",
                "...........",
                ".....X.....",
                "...XXXXX..."
            };
            loadLayout(standardLayout, 11);
        }
    }

    hash_ = computeFullHash();
    history_.reserve(256);
    history_.push_back(hash_);
}

bool Board::isCorner(Square sq) const {
    int r = row(sq);
    int c = col(sq);
    int last = rules_.boardSize - 1;
    return (r == 0 || r == last) && (c == 0 || c == last);
}

bool Board::isThrone(Square sq) const {
    int mid = rules_.boardSize / 2;
    return row(sq) == mid && col(sq) == mid;
}

bool Board::isHostileFor(Square sq, Side victimSide, bool victimIsKing) const {
    if (isCorner(sq)) {
        return true;
    }
    if (isThrone(sq) && grid_[sq] == Piece::Empty) {
        return victimIsKing ? rules_.throneHostileToKing : rules_.hostileThrone;
    }

    Piece p = grid_[sq];
    if (p == Piece::Empty) {
        return false;
    }
    if (p == Piece::King) {
        return victimSide == Side::Attackers && rules_.kingCanAssistCapture;
    }
    return pieceSide(p) != victimSide;
}

bool Board::isKingCaptured() const {
    if (kingSq_ == INVALID_SQUARE) return true;

    int kr = row(kingSq_);
    int kc = col(kingSq_);
    int mid = rules_.boardSize / 2;
    bool onOrNextToThrone = (std::abs(kr - mid) + std::abs(kc - mid)) <= 1;

    if (rules_.fourSideKingCapture || onOrNextToThrone) {
        int hostileCount = 0;
        for (int d = 0; d < 4; ++d) {
            int nr = kr + DR[d];
            int nc = kc + DC[d];
            if (!inBounds(nr, nc)) {
                return false;
            }
            if (isHostileFor(toSquare(nr, nc), Side::Defenders, true)) {
                ++hostileCount;
            }
        }
        return hostileCount == 4;
    }

    // 2-sided sandwich capture for King (Tablut / Brandubh outside throne area)
    bool vert = inBounds(kr - 1, kc) && inBounds(kr + 1, kc) &&
                isHostileFor(toSquare(kr - 1, kc), Side::Defenders, true) &&
                isHostileFor(toSquare(kr + 1, kc), Side::Defenders, true);
    bool horiz = inBounds(kr, kc - 1) && inBounds(kr, kc + 1) &&
                 isHostileFor(toSquare(kr, kc - 1), Side::Defenders, true) &&
                 isHostileFor(toSquare(kr, kc + 1), Side::Defenders, true);
    return vert || horiz;
}

void Board::resolveCaptures(Square movedTo, Side moverSide, UndoInfo& undo) {
    int r = row(movedTo);
    int c = col(movedTo);
    Side enemySide = opposite(moverSide);
    Piece enemyPiece = (enemySide == Side::Attackers) ? Piece::Attacker : Piece::Defender;

    // 1. Standard 2-sided sandwich captures
    for (int d = 0; d < 4; ++d) {
        int nr = r + DR[d];
        int nc = c + DC[d];
        if (!inBounds(nr, nc)) continue;

        Square adjSq = toSquare(nr, nc);
        Piece adjPiece = grid_[adjSq];
        if (adjPiece == Piece::Empty || adjPiece == Piece::King) continue;
        if (pieceSide(adjPiece) != enemySide) continue;

        int br = nr + DR[d];
        int bc = nc + DC[d];
        if (!inBounds(br, bc)) continue;

        Square behindSq = toSquare(br, bc);
        if (isHostileFor(behindSq, enemySide, false)) {
            if (undo.capturedCount < undo.captured.size()) {
                undo.captured[undo.capturedCount++] = {adjSq, adjPiece};
            }
            hash_ ^= g_pieceKeys[static_cast<int>(adjPiece)][adjSq];
            grid_[adjSq] = Piece::Empty;
        }
    }

    // 2. Copenhagen Shield Wall captures along the board edges
    if (rules_.shieldWallCaptures) {
        int last = rules_.boardSize - 1;
        auto checkEdgeLine = [&](bool isRow, int fixedIdx) {
            auto getSq = [&](int pos) -> Square {
                return isRow ? toSquare(fixedIdx, pos) : toSquare(pos, fixedIdx);
            };
            auto getInwardSq = [&](int pos) -> Square {
                int inward = (fixedIdx == 0) ? 1 : last - 1;
                return isRow ? toSquare(inward, pos) : toSquare(pos, inward);
            };
            auto isFriendlyOrCorner = [&](Square sq) -> bool {
                if (isCorner(sq)) return true;
                Piece p = grid_[sq];
                if (moverSide == Side::Attackers) return p == Piece::Attacker;
                return p == Piece::Defender || (p == Piece::King && rules_.kingCanAssistCapture);
            };

            for (int s = 1; s < last; ++s) {
                Piece p = grid_[getSq(s)];
                if (p != enemyPiece && !(enemySide == Side::Defenders && p == Piece::King)) continue;
                if (!isFriendlyOrCorner(getSq(s - 1))) continue;

                int e = s;
                while (e < last) {
                    Piece ep = grid_[getSq(e)];
                    if (ep != enemyPiece && !(enemySide == Side::Defenders && ep == Piece::King)) break;
                    ++e;
                }
                if (!isFriendlyOrCorner(getSq(e)) || (e - s < 2)) {
                    s = e;
                    continue;
                }

                bool allPinned = true;
                for (int k = s; k < e; ++k) {
                    if (!isFriendlyOrCorner(getInwardSq(k))) {
                        allPinned = false;
                        break;
                    }
                }
                if (allPinned) {
                    for (int k = s; k < e; ++k) {
                        Square csq = getSq(k);
                        if (grid_[csq] == enemyPiece) {
                            if (undo.capturedCount < undo.captured.size()) {
                                undo.captured[undo.capturedCount++] = {csq, grid_[csq]};
                            }
                            hash_ ^= g_pieceKeys[static_cast<int>(grid_[csq])][csq];
                            grid_[csq] = Piece::Empty;
                        }
                    }
                }
                s = e;
            }
        };

        if (r <= 1) checkEdgeLine(true, 0);
        if (r >= last - 1) checkEdgeLine(true, last);
        if (c <= 1) checkEdgeLine(false, 0);
        if (c >= last - 1) checkEdgeLine(false, last);
    }

    // 3. King capture check
    if (moverSide == Side::Attackers && isKingCaptured()) {
        if (undo.capturedCount < undo.captured.size()) {
            undo.captured[undo.capturedCount++] = {kingSq_, Piece::King};
        }
        hash_ ^= g_pieceKeys[static_cast<int>(Piece::King)][kingSq_];
        grid_[kingSq_] = Piece::Empty;
        kingSq_ = INVALID_SQUARE;
        result_ = GameResult::AttackersWin;
    }
}

int Board::repetitionCount() const {
    int count = 0;
    for (auto h : history_) {
        if (h == hash_) ++count;
    }
    return count;
}

bool Board::isThreefoldRepetition() const {
    return repetitionCount() >= 3;
}

UndoInfo Board::makeMove(const Move& move) {
    UndoInfo undo;
    undo.movedPiece = grid_[move.from];
    undo.prevKingSquare = kingSq_;
    undo.prevResult = result_;
    undo.prevHash = hash_;

    Side moverSide = side_;
    int pIdx = static_cast<int>(undo.movedPiece);

    hash_ ^= g_pieceKeys[pIdx][move.from];
    hash_ ^= g_pieceKeys[pIdx][move.to];

    grid_[move.to] = undo.movedPiece;
    grid_[move.from] = Piece::Empty;

    if (undo.movedPiece == Piece::King) {
        kingSq_ = move.to;
        int r = row(move.to);
        int c = col(move.to);
        int last = rules_.boardSize - 1;
        bool escaped = rules_.kingCanEscapeToCorners
            ? isCorner(move.to)
            : (r == 0 || r == last || c == 0 || c == last);

        if (escaped) {
            result_ = GameResult::DefendersWin;
            side_ = opposite(side_);
            hash_ ^= g_sideKey;
            history_.push_back(hash_);
            return undo;
        }
    }

    resolveCaptures(move.to, moverSide, undo);

    if (rules_.exitFortWins && result_ == GameResult::Ongoing && kingSq_ != INVALID_SQUARE) {
        int last = rules_.boardSize - 1;
        int kr = row(kingSq_), kc = col(kingSq_);
        if (kr == 0 || kr == last || kc == 0 || kc == last) {
            std::vector<bool> visited(cells(), false);
            std::queue<Square> q;
            q.push(kingSq_);
            visited[kingSq_] = true;
            int emptyCount = 0;
            bool sealed = true;

            while (!q.empty() && sealed) {
                Square cur = q.front();
                q.pop();
                int cr = row(cur), cc = col(cur);
                for (int d = 0; d < 4; ++d) {
                    int nr = cr + DR[d];
                    int nc = cc + DC[d];
                    if (!inBounds(nr, nc)) continue;
                    Square nxt = toSquare(nr, nc);
                    Piece np = grid_[nxt];
                    if (np == Piece::Attacker) {
                        sealed = false;
                        break;
                    }
                    if (np == Piece::Empty && !visited[nxt]) {
                        visited[nxt] = true;
                        ++emptyCount;
                        if (emptyCount > 12) {
                            sealed = false;
                            break;
                        }
                        q.push(nxt);
                    }
                }
            }
            if (sealed && emptyCount >= 1) {
                result_ = GameResult::DefendersWin;
            }
        }
    }

    side_ = opposite(side_);
    hash_ ^= g_sideKey;
    history_.push_back(hash_);

    if (result_ == GameResult::Ongoing && isThreefoldRepetition()) {
        result_ = GameResult::Draw;
    }

    return undo;
}

void Board::unmakeMove(const Move& move, const UndoInfo& undo) {
    history_.pop_back();
    hash_ = undo.prevHash;
    side_ = opposite(side_);
    result_ = undo.prevResult;
    kingSq_ = undo.prevKingSquare;

    grid_[move.from] = undo.movedPiece;
    grid_[move.to] = Piece::Empty;

    for (uint8_t i = 0; i < undo.capturedCount; ++i) {
        grid_[undo.captured[i].sq] = undo.captured[i].piece;
    }
}

std::string Board::toAscii() const {
    std::ostringstream oss;
    int s = rules_.boardSize;

    for (int r = 0; r < s; ++r) {
        int rank = s - r;
        if (rank < 10) oss << ' ';
        oss << rank << ' ';

        for (int c = 0; c < s; ++c) {
            Square sq = toSquare(r, c);
            Piece p = grid_[sq];
            if (p == Piece::Attacker)      oss << "X ";
            else if (p == Piece::Defender) oss << "O ";
            else if (p == Piece::King)     oss << "K ";
            else if (isCorner(sq))         oss << "# ";
            else if (isThrone(sq))         oss << "+ ";
            else                           oss << ". ";
        }
        oss << '\n';
    }

    oss << "   ";
    for (int c = 0; c < s; ++c) {
        oss << static_cast<char>('a' + c) << ' ';
    }
    oss << "\nSide to move: " << (side_ == Side::Attackers ? "Attackers (X)" : "Defenders (O/K)") << '\n';
    return oss.str();
}

} // namespace hnefatafl
