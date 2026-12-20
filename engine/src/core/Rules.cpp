#include "core/Rules.hpp"
#include <algorithm>

namespace hnefatafl {

RuleSet RuleSet::copenhagen() {
    RuleSet r;
    r.name = "copenhagen";
    r.boardSize = 11;
    r.kingCanEscapeToCorners = true;
    r.fourSideKingCapture = true;
    r.kingCanAssistCapture = true;
    r.hostileThrone = true;
    r.throneHostileToKing = true;
    r.shieldWallCaptures = true;
    r.exitFortWins = true;
    return r;
}

RuleSet RuleSet::fetlar() {
    RuleSet r;
    r.name = "fetlar";
    r.boardSize = 11;
    r.kingCanEscapeToCorners = true;
    r.fourSideKingCapture = true;
    r.kingCanAssistCapture = false;
    r.hostileThrone = true;
    r.throneHostileToKing = true;
    r.shieldWallCaptures = false;
    r.exitFortWins = false;
    return r;
}

RuleSet RuleSet::edgeEscape() {
    RuleSet r;
    r.name = "edge_escape";
    r.boardSize = 11;
    r.kingCanEscapeToCorners = false;
    r.fourSideKingCapture = true;
    r.kingCanAssistCapture = true;
    r.hostileThrone = true;
    r.throneHostileToKing = true;
    r.shieldWallCaptures = false;
    r.exitFortWins = false;
    return r;
}

RuleSet RuleSet::tablut() {
    RuleSet r;
    r.name = "tablut";
    r.boardSize = 9;
    r.kingCanEscapeToCorners = false; // Escape to any edge square
    r.fourSideKingCapture = false;    // 2-sided capture outside throne/adjacent
    r.kingCanAssistCapture = false;
    r.hostileThrone = true;
    r.throneHostileToKing = true;
    r.shieldWallCaptures = false;
    r.exitFortWins = false;
    return r;
}

RuleSet RuleSet::ashtonTablut() {
    RuleSet r;
    r.name = "ashton_tablut";
    r.boardSize = 9;
    r.kingCanEscapeToCorners = true; // Escape to corners
    r.fourSideKingCapture = true;
    r.kingCanAssistCapture = true;
    r.hostileThrone = true;
    r.throneHostileToKing = true;
    r.shieldWallCaptures = false;
    r.exitFortWins = false;
    return r;
}

RuleSet RuleSet::brandubh() {
    RuleSet r;
    r.name = "brandubh";
    r.boardSize = 7;
    r.kingCanEscapeToCorners = true;
    r.fourSideKingCapture = false; // 2-sided capture outside throne/adjacent
    r.kingCanAssistCapture = true;
    r.hostileThrone = true;
    r.throneHostileToKing = true;
    r.shieldWallCaptures = false;
    r.exitFortWins = false;
    return r;
}

RuleSet RuleSet::tawlbwrdd() {
    RuleSet r;
    r.name = "tawlbwrdd";
    r.boardSize = 11;
    r.kingCanEscapeToCorners = false; // Escape to any edge square
    r.fourSideKingCapture = true;
    r.kingCanAssistCapture = true;
    r.hostileThrone = true;
    r.throneHostileToKing = true;
    r.shieldWallCaptures = false;
    r.exitFortWins = false;
    return r;
}

RuleSet RuleSet::fromName(const std::string& name) {
    std::string lower = name;
    std::transform(lower.begin(), lower.end(), lower.begin(), ::tolower);
    if (lower == "fetlar") return fetlar();
    if (lower == "edge_escape" || lower == "edge") return edgeEscape();
    if (lower == "tablut") return tablut();
    if (lower == "ashton_tablut" || lower == "ashton") return ashtonTablut();
    if (lower == "brandubh") return brandubh();
    if (lower == "tawlbwrdd") return tawlbwrdd();
    return copenhagen();
}

} // namespace hnefatafl
