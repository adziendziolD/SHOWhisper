cmake_minimum_required(VERSION 3.24)
project(SHOWhisperEngine LANGUAGES C CXX)

include(FetchContent)
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_IS_DEV OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_SERVER OFF CACHE BOOL "" FORCE)
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
set(GGML_METAL ON CACHE BOOL "" FORCE)
set(GGML_METAL_EMBED_LIBRARY ON CACHE BOOL "" FORCE)
set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
set(GGML_BLAS OFF CACHE BOOL "" FORCE)
set(GGML_ACCELERATE ON CACHE BOOL "" FORCE)
FetchContent_Declare(whisper_cpp
    URL https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.9.6
    URL_HASH SHA256=7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE)
FetchContent_MakeAvailable(whisper_cpp)

add_executable(showhisper-engine engine.cpp)
target_compile_features(showhisper-engine PRIVATE cxx_std_17)
target_link_libraries(showhisper-engine PRIVATE whisper)
target_include_directories(showhisper-engine SYSTEM PRIVATE "${whisper_cpp_SOURCE_DIR}/examples")
set_target_properties(showhisper-engine PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/bundle")

# The archive includes the complete upstream Silero model as a test fixture.
# Verify against ggml-org/whisper-vad before shipping it for offline use.
set(vad "${whisper_cpp_SOURCE_DIR}/models/for-tests-silero-v6.2.0-ggml.bin")
file(SHA256 "${vad}" vad_hash)
if(NOT vad_hash STREQUAL "2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987")
    message(FATAL_ERROR "Silero model checksum mismatch")
endif()
configure_file("${vad}" bundle/silero.bin COPYONLY)
configure_file("${whisper_cpp_SOURCE_DIR}/LICENSE" bundle/whisper-LICENSE.txt COPYONLY)
configure_file(NOTICES.txt bundle/NOTICES.txt COPYONLY)
