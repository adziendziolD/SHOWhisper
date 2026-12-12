// One persistent model per process. stdin is a JSON line followed by exactly
// 'samples' little-endian float32 values. stdout is JSON lines only. No audio
// files, listening sockets, or model-specific dependencies in the Electron UI.
#include "whisper.h"
#include "ggml-backend.h"
#include "json.hpp"

#include <algorithm>
#include <iostream>
#include <memory>
#include <string>
#include <vector>

using nlohmann::json;

static void send(const json &value) {
    std::cout << value.dump(-1, ' ', false, json::error_handler_t::replace) << std::endl;
}

static whisper_full_params options(bool file) {
    auto params = whisper_full_default_params(file ? WHISPER_SAMPLING_BEAM_SEARCH : WHISPER_SAMPLING_GREEDY);
    params.print_progress = params.print_realtime = params.print_timestamps = false;
    params.no_context = true; // never condition one dictation on another
    params.single_segment = params.no_timestamps = !file;
    params.suppress_nst = true;
    params.greedy.best_of = 1;
    params.beam_search.beam_size = 3;
    params.temperature_inc = file ? 0.4f : 0.0f;
    return params;
}

static json transcribe(whisper_context *ctx, const char *vad, const json &request, const std::vector<float> &pcm) {
    const bool file = request.at("file");
    const auto language = request.at("language").get<std::string>();
    const auto prompt = request.value("prompt", "");
    auto params = options(file);
    params.language = language.c_str();
    if (!prompt.empty()) params.initial_prompt = prompt.c_str();
    params.vad = true;
    params.vad_model_path = vad;
    params.vad_params.threshold = 0.4f;
    params.vad_params.min_speech_duration_ms = 120;
    params.vad_params.min_silence_duration_ms = 500;
    params.vad_params.speech_pad_ms = 220;
    params.vad_params.samples_overlap = 0;
    if (file) {
        params.progress_callback = [](whisper_context *, whisper_state *, int pct, void *) {
            send({{"progress", pct}});
        };
    }
    if (whisper_full(ctx, params, pcm.data(), static_cast<int>(pcm.size())) != 0) {
        return {{"error", "Whisper inference failed"}};
    }

    json segments = json::array();
    std::string text;
    const int count = whisper_full_n_segments(ctx);
    for (int i = 0; i < count; ++i) {
        const auto *part = whisper_full_get_segment_text(ctx, i);
        text += part;
        if (file) {
            segments.push_back({{"start", 10 * whisper_full_get_segment_t0(ctx, i)},
                                {"end", 10 * whisper_full_get_segment_t1(ctx, i)}, {"text", part}});
        }
    }
    const auto *lang = count ? whisper_lang_str(whisper_full_lang_id(ctx)) : nullptr;
    return {{"text", text}, {"language", lang ? lang : ""}, {"segments", segments}};
}

int main(int argc, char **argv) {
    whisper_log_set([](ggml_log_level level, const char *message, void *) {
        if (level == GGML_LOG_LEVEL_ERROR) std::cerr << message;
    }, nullptr);
    if (argc == 3 && std::string(argv[1]) == "--smoke") {
        auto *vad = whisper_vad_init_from_file_with_params(argv[2], whisper_vad_default_context_params());
        if (!vad) return 1;
        whisper_vad_free(vad);
        send({{"version", whisper_version()}});
        return 0;
    }
    if (argc != 4) return 1;
    auto opts = whisper_context_default_params();
    opts.use_gpu = std::string(argv[3]) == "metal" &&
        (ggml_backend_dev_by_type(GGML_BACKEND_DEVICE_TYPE_GPU) ||
         ggml_backend_dev_by_type(GGML_BACKEND_DEVICE_TYPE_IGPU));
    opts.flash_attn = true;
    std::unique_ptr<whisper_context, decltype(&whisper_free)> ctx(
        whisper_init_from_file_with_params(argv[1], opts), whisper_free);
    if (!ctx) return 2;

    // Compile the Metal kernels here so the first real utterance is warm.
    auto warm = options(false);
    warm.language = "en";
    warm.max_tokens = 2;
    std::vector<float> silence(WHISPER_SAMPLE_RATE, 0.0f);
    if (whisper_full(ctx.get(), warm, silence.data(), silence.size()) != 0) return 3;
    send({{"device", opts.use_gpu ? "metal" : "cpu"}});

    std::string line;
    while (std::getline(std::cin, line)) {
        const auto request = json::parse(line);
        const int n = request.at("samples");
        // Dictation requests fit a single Whisper window. Files use timestamped
        // decoding, bounded by the streaming reader in the Node worker.
        const int limit = request.at("file").get<bool>() ? 300 : 29;
        if (n <= 0 || n > limit * WHISPER_SAMPLE_RATE) return 4;
        std::vector<float> pcm(n);
        if (!std::cin.read(reinterpret_cast<char *>(pcm.data()), n * sizeof(float))) return 5;
        send(transcribe(ctx.get(), argv[2], request, pcm));
    }
}
