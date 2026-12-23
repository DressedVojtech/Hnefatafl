#include "cli/Protocol.hpp"
#include "ai/Evaluator.hpp"
#include "core/MoveGenerator.hpp"
#include <cctype>
#include <iostream>
#include <sstream>

namespace hnefatafl {

Protocol::Protocol() : board_(RuleSet::copenhagen()) {}

std::vector<std::string> Protocol::tokenize(const std::string& line) {
    std::vector<std::string> tokens;
    std::istringstream iss(line);
    std::string tok;
    while (iss >> tok) {
        tokens.push_back(tok);
    }
    return tokens;
}

bool Protocol::parseMove(const std::string& text, Move& outMove) const {
    auto dashPos = text.find('-');
    if (dashPos == std::string::npos || dashPos < 2 || dashPos + 2 >= text.size()) {
        return false;
    }

    auto parseSquare = [&](const std::string& s) -> Square {
        if (s.size() < 2) return INVALID_SQUARE;
        char file = static_cast<char>(std::tolower(static_cast<unsigned char>(s[0])));
        int col = file - 'a';
        int rank = 0;
        try {
            rank = std::stoi(s.substr(1));
        } catch (...) {
            return INVALID_SQUARE;
        }
        int row = board_.size() - rank;
        if (!board_.inBounds(row, col)) return INVALID_SQUARE;
        return board_.toSquare(row, col);
    };

    Square from = parseSquare(text.substr(0, dashPos));
    Square to = parseSquare(text.substr(dashPos + 1));
    if (from == INVALID_SQUARE || to == INVALID_SQUARE) {
        return false;
    }

    Move candidate{from, to};
    auto legal = MoveGenerator::generateLegalMoves(board_);
    for (const auto& m : legal) {
        if (m == candidate) {
            outMove = candidate;
            return true;
        }
    }
    return false;
}

void Protocol::handleRules(const std::vector<std::string>& tokens) {
    if (tokens.size() < 2) {
        std::cout << "rules " << board_.rules().name << '\n';
        return;
    }
    board_ = Board(RuleSet::fromName(tokens[1]));
    std::cout << "ok rules " << board_.rules().name << '\n';
}

void Protocol::handlePosition(const std::vector<std::string>& tokens) {
    if (tokens.size() < 2) {
        std::cout << "error missing position arguments\n";
        return;
    }

    size_t idx = 1;
    if (tokens[idx] == "startpos") {
        board_.reset();
        ++idx;
    } else {
        std::cout << "error unsupported position type (use 'startpos')\n";
        return;
    }

    if (idx < tokens.size() && tokens[idx] == "moves") {
        ++idx;
        for (; idx < tokens.size(); ++idx) {
            Move m;
            if (!parseMove(tokens[idx], m)) {
                std::cout << "error illegal move: " << tokens[idx] << '\n';
                return;
            }
            board_.makeMove(m);
        }
    }
}

void Protocol::handleGo(const std::vector<std::string>& tokens) {
    int depth = 4;
    for (size_t i = 1; i + 1 < tokens.size(); ++i) {
        if (tokens[i] == "depth") {
            try {
                depth = std::stoi(tokens[i + 1]);
            } catch (...) {
                depth = 4;
            }
        }
    }

    if (board_.result() != GameResult::Ongoing) {
        if (board_.result() == GameResult::AttackersWin) {
            std::cout << "info result attackers_win\n";
        } else if (board_.result() == GameResult::DefendersWin) {
            std::cout << "info result defenders_win\n";
        } else if (board_.result() == GameResult::Draw) {
            std::cout << "info result draw\n";
        }
        std::cout << "info game over\n";
        std::cout << "bestmove none\n";
        return;
    }

    SearchResult res = search_.findBestMove(board_, depth);

    std::cout << "info depth " << res.depthReached
              << " score " << res.score
              << " nodes " << res.nodes
              << " time " << res.elapsedMs;

    if (!res.pv.empty()) {
        std::cout << " pv";
        for (const auto& m : res.pv) {
            std::cout << ' ' << m.toString(board_.size());
        }
    }
    std::cout << '\n';
    std::cout << "bestmove " << res.bestMove.toString(board_.size()) << '\n';
}

void Protocol::handleMove(const std::vector<std::string>& tokens) {
    if (tokens.size() < 2) {
        std::cout << "error usage: move <from-to>\n";
        return;
    }

    Move m;
    if (!parseMove(tokens[1], m)) {
        std::cout << "error illegal move: " << tokens[1] << '\n';
        return;
    }

    board_.makeMove(m);
    std::cout << "ok " << m.toString(board_.size()) << '\n';

    if (board_.result() == GameResult::AttackersWin) {
        std::cout << "info result attackers_win\n";
    } else if (board_.result() == GameResult::DefendersWin) {
        std::cout << "info result defenders_win\n";
    } else if (board_.result() == GameResult::Draw) {
        std::cout << "info result draw\n";
    }
}

void Protocol::handleMoves() const {
    auto moves = MoveGenerator::generateLegalMoves(board_);
    std::cout << "moves (" << moves.size() << "):";
    for (const auto& m : moves) {
        std::cout << ' ' << m.toString(board_.size());
    }
    std::cout << '\n';
}

void Protocol::handleEval() const {
    int score = Evaluator::evaluate(board_);
    std::cout << "eval " << score << " (side to move perspective)\n";
    if (board_.result() == GameResult::AttackersWin) {
        std::cout << "info result attackers_win\n";
    } else if (board_.result() == GameResult::DefendersWin) {
        std::cout << "info result defenders_win\n";
    } else if (board_.result() == GameResult::Draw) {
        std::cout << "info result draw\n";
    }
}

void Protocol::printHelp() const {
    std::cout << "Available commands:\n"
              << "  rules <copenhagen|fetlar|edge_escape>\n"
              << "  position startpos [moves m1 m2 ...]\n"
              << "  go depth <n>\n"
              << "  move <from-to>\n"
              << "  moves\n"
              << "  eval\n"
              << "  d\n"
              << "  help\n"
              << "  quit\n";
}

void Protocol::handleCommand(const std::string& line) {
    auto tokens = tokenize(line);
    if (tokens.empty()) return;

    const std::string& cmd = tokens[0];
    if (cmd == "rules") {
        handleRules(tokens);
    } else if (cmd == "position") {
        handlePosition(tokens);
    } else if (cmd == "go") {
        handleGo(tokens);
    } else if (cmd == "move") {
        handleMove(tokens);
    } else if (cmd == "moves") {
        handleMoves();
    } else if (cmd == "eval") {
        handleEval();
    } else if (cmd == "d") {
        std::cout << board_.toAscii();
    } else if (cmd == "help") {
        printHelp();
    } else {
        std::cout << "error unknown command: " << cmd << '\n';
    }
}

void Protocol::loop() {
    std::string line;
    while (std::getline(std::cin, line)) {
        if (line == "quit" || line == "exit") {
            break;
        }
        handleCommand(line);
        std::cout << std::flush;
    }
}


std::string Protocol::execute(const std::string& line) {
    std::ostringstream oss;
    std::streambuf* oldBuf = std::cout.rdbuf(oss.rdbuf());
    try {
        handleCommand(line);
    } catch (...) {
        std::cout.rdbuf(oldBuf);
        throw;
    }
    std::cout.rdbuf(oldBuf);
    return oss.str();
}

} // namespace hnefatafl