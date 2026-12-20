cmake_minimum_required(VERSION 3.16)
project(hnefatafl CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(NOT CMAKE_BUILD_TYPE)
    set(CMAKE_BUILD_TYPE Release)
endif()

add_library(hnefatafl_core STATIC
    engine/src/core/Rules.cpp
    engine/src/core/Board.cpp
    engine/src/core/MoveGenerator.cpp
    engine/src/ai/Evaluator.cpp
    engine/src/ai/TranspositionTable.cpp
    engine/src/ai/Search.cpp
    engine/src/cli/Protocol.cpp
)

target_include_directories(hnefatafl_core PUBLIC engine/include)
target_compile_options(hnefatafl_core PRIVATE -Wall -Wextra -Wpedantic)
if(CMAKE_BUILD_TYPE STREQUAL "Release")
    target_compile_options(hnefatafl_core PRIVATE -O3 -march=native)
endif()


add_executable(hnefatafl_engine
    engine/src/main.cpp
)

target_link_libraries(hnefatafl_engine PRIVATE hnefatafl_core)