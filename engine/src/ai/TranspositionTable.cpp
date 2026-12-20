#include "ai/TranspositionTable.hpp"
#include <algorithm>

namespace hnefatafl {

TranspositionTable::TranspositionTable(size_t sizeMB) {
    size_t bytes = sizeMB * 1024 * 1024;
    size_t rawCount = std::max<size_t>(1024, bytes / sizeof(TTEntry));

    // Round down to power of two for fast bitmask indexing
    size_t count = 1;
    while (count * 2 <= rawCount) {
        count *= 2;
    }

    table_.resize(count);
    mask_ = count - 1;
}

void TranspositionTable::clear() {
    std::fill(table_.begin(), table_.end(), TTEntry{});
}

bool TranspositionTable::probe(uint64_t key, TTEntry& outEntry) const {
    const TTEntry& entry = table_[key & mask_];
    if (entry.flag != TTFlag::None && entry.key == key) {
        outEntry = entry;
        return true;
    }
    return false;
}

void TranspositionTable::store(uint64_t key, int depth, int score, TTFlag flag, const Move& bestMove) {
    TTEntry& entry = table_[key & mask_];
    // Replace if empty, different position, or deeper/equal search
    if (entry.flag == TTFlag::None || entry.key != key || depth >= entry.depth) {
        entry.key = key;
        entry.depth = static_cast<int8_t>(depth);
        entry.score = static_cast<int32_t>(score);
        entry.flag = flag;
        if (bestMove.isValid()) {
            entry.bestMove = bestMove;
        }
    }
}

} // namespace hnefatafl