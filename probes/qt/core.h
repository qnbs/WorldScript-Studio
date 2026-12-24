#pragma once
// Matches core/src/lib.rs. The size check in main.cpp and the test there keep both sides together.
#include <cstddef>
#include <cstdint>

extern "C" {
struct ProbeSummary {
    bool ok;
    std::uint32_t schema_version;
    std::uint32_t chapters;
    std::uint64_t words;
    char text[256];
};
bool probe_read_project(const std::uint8_t *data, std::size_t len, ProbeSummary *out);
}
