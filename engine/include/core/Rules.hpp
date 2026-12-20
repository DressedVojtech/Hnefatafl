#ifndef HNEFATAFL_CORE_RULES_HPP
#define HNEFATAFL_CORE_RULES_HPP

#include <string>

namespace hnefatafl {

struct RuleSet {
    std::string name;
    int boardSize = 11;
    bool kingCanEscapeToCorners = true;
    bool fourSideKingCapture = true;
    bool kingCanAssistCapture = true;
    bool hostileThrone = true;
    bool throneHostileToKing = true;
    bool shieldWallCaptures = false;
    bool exitFortWins = false;

    static RuleSet copenhagen();
    static RuleSet fetlar();
    static RuleSet edgeEscape();
    static RuleSet tablut();
    static RuleSet ashtonTablut();
    static RuleSet brandubh();
    static RuleSet tawlbwrdd();
    static RuleSet fromName(const std::string& name);
};

} // namespace hnefatafl

#endif // HNEFATAFL_CORE_RULES_HPP
