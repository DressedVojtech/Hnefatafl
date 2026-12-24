cmake_minimum_required(VERSION 3.22.1)
project(hnefatafl_jni CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Cesta ke kořeni repozitáře z app/android/app/src/main/cpp
set(ENGINE_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../../../../../../engine")

add_library(hnefatafl_jni SHARED
    native-lib.cpp
    "${ENGINE_ROOT}/src/core/Rules.cpp"
    "${ENGINE_ROOT}/src/core/Board.cpp"
    "${ENGINE_ROOT}/src/core/MoveGenerator.cpp"
    "${ENGINE_ROOT}/src/ai/Evaluator.cpp"
    "${ENGINE_ROOT}/src/ai/TranspositionTable.cpp"
    "${ENGINE_ROOT}/src/ai/Search.cpp"
    "${ENGINE_ROOT}/src/cli/Protocol.cpp"
)

target_include_directories(hnefatafl_jni PRIVATE "${ENGINE_ROOT}/include")
target_compile_options(hnefatafl_jni PRIVATE -O3 -Wall)

find_library(log-lib log)
target_link_libraries(hnefatafl_jni ${log-lib})

target_link_options(hnefatafl_jni PRIVATE "-Wl,-z,max-page-size=16384" "-Wl,-z,common-page-size=16384")
