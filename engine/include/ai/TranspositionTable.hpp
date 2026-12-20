#ifndef HNEFATAFL_AI_TRANSPOSITION_TABLE_HPP
#define HNEFATAFL_AI_TRANSPOSITION_TABLE_HPP

#include "core/Types.hpp"
#include <cstdint>
#include <vector>

namespace hnefatafl {

enum class TTFlag : uint8_t {
    None = 0,
    Exact = 1,
    LowerBound = 2,
    UpperBound = 3
};

struct TTEntry {
    uint64_t key = 0;
    int32_t score = 0;
    int8_t depth = -1;
    TTFlag flag = TTFlag::None;
    Move bestMove{};
};

class TranspositionTable {
public:
    explicit TranspositionTable(size_t sizeMB = 64);

    void clear();
    bool probe(uint64_t key, TTEntry& outEntry) const;
    void store(uint64_t key, int depth, int score, TTFlag flag, const Move& bestMove);

private:
    std::vector<TTEntry> table_;
    size_t mask_ = 0;
};

} // namespace hnefatafl

#endif // HNEFATAFL_AI_TRANSPOSITION_TABLE_HPP