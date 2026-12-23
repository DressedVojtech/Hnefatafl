#ifndef HNEFATAFL_CLI_PROTOCOL_HPP
#define HNEFATAFL_CLI_PROTOCOL_HPP

#include "ai/Search.hpp"
#include "core/Board.hpp"
#include "core/Types.hpp"
#include <string>
#include <vector>

namespace hnefatafl {

class Protocol {
public:
    Protocol();

    void loop();
    std::string execute(const std::string& line);

private:
    Board board_;
    Search search_;

    void handleCommand(const std::string& line);
    void handleRules(const std::vector<std::string>& tokens);
    void handlePosition(const std::vector<std::string>& tokens);
    void handleGo(const std::vector<std::string>& tokens);
    void handleMove(const std::vector<std::string>& tokens);
    void handleMoves() const;
    void handleEval() const;
    void printHelp() const;

    bool parseMove(const std::string& text, Move& outMove) const;
    static std::vector<std::string> tokenize(const std::string& line);
};

} // namespace hnefatafl

#endif // HNEFATAFL_CLI_PROTOCOL_HPP