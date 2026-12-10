// Interleaved stereo PCM. The render thread exclusively owns Mixer and its decks.
// A loaded source must remain immutable and alive until unloaded on that thread.
#include <cmath>
#include <cstdint>
#if defined(_WIN32)
#define API extern "C" __declspec(dllexport)
#else
#define API extern "C" __attribute__((visibility("default")))
#endif

struct Deck {
    const float* pcm{};
    uint32_t frames{}, sourceRate{}, first{}, end{};
    double position{}, speed{1};
    float trim{1}, level{1};
    bool playing{}, cue{};
};
struct Mixer {
    Deck decks[99];
    uint32_t rate;
    float left{1}, right{1};
};

// Creation and destruction are control-thread operations with the device stopped.
API Mixer* mixer_create(uint32_t rate) {
    if (rate < 8000 || rate > 384000) return nullptr;
    return new Mixer{{}, rate};
}
API void mixer_destroy(Mixer* m) { delete m; }
API bool deck_load(Mixer* m, unsigned id, const float* pcm, uint32_t frames, uint32_t rate) {
    if (!m || id >= 99 || !pcm || !frames || rate < 8000 || rate > 384000) return false;
    m->decks[id] = Deck{pcm, frames, rate};
    return true;
}
API bool deck_seek(Mixer* m, unsigned id, double frame) {
    if (!m || id >= 99 || !(frame >= 0 && frame < m->decks[id].frames)) return false;
    auto& d = m->decks[id];
    d.position = frame;
    if (frame < d.first || frame >= d.end) d.end = 0;
    return true;
}
API bool deck_transport(Mixer* m, unsigned id, bool playing, double speed) {
    if (!m || id >= 99 || !m->decks[id].pcm || !(speed >= -1 && speed <= 3)) return false;
    auto& d = m->decks[id];
    d.playing = playing;
    d.speed = speed;
    return true;
}
API bool deck_loop(Mixer* m, unsigned id, uint32_t first, uint32_t end) {
    if (!m || id >= 99 || (end && (first >= end || end > m->decks[id].frames))) return false;
    auto& d = m->decks[id];
    d.first = first;
    d.end = end;
    if (end && (d.position < first || d.position >= end)) d.position = first;
    return true;
}
API bool deck_mix(Mixer* m, unsigned id, float trim, float level, bool cue) {
    if (!m || id >= 99 || !(trim >= 0 && trim <= 8 && level >= 0 && level <= 1)) return false;
    auto& d = m->decks[id];
    d.trim = trim;
    d.level = level;
    d.cue = cue;
    return true;
}
API bool mixer_crossfade(Mixer* m, float x, bool equalPower) {
    if (!m || !(x >= 0 && x <= 1)) return false;
    m->left = equalPower && x < 1 ? std::cos(x * 1.57079632679f) : 1-x;
    m->right = equalPower ? std::sin(x * 1.57079632679f) : x;
    return true;
}
static float ceiling(float value) {
    return value > 1 ? 1 : value < -1 ? -1 : value;
}
// Output layout per frame: master L/R, pre-fader listen L/R.
API void mixer_render(Mixer* m, float* out, unsigned count) {
    for (unsigned frame = 0; frame < count; ++frame, out += 4) {
        float bus[4]{};
        for (unsigned id = 0; id < 99; ++id) {
            auto& d = m->decks[id];
            if (!d.playing) continue;
            const auto i = static_cast<uint32_t>(d.position);
            auto next = i + 1;
            if (d.end && next == d.end) next = d.first;
            else if (next == d.frames) next = i;
            const float fraction = static_cast<float>(d.position - i);
            for (unsigned ch = 0; ch < 2; ++ch) {
                float a = d.pcm[2ull*i + ch], b = d.pcm[2ull*next + ch];
                float sample = (a + (b-a)*fraction) * d.trim;
                bus[ch] += sample * d.level * ((id % 2) ? m->right : m->left);
                if (d.cue) bus[2+ch] += sample;
            }
            d.position += d.speed * d.sourceRate / m->rate;
            if (d.end && (d.position < d.first || d.position >= d.end)) {
                const double length = d.end - d.first;
                double offset = std::fmod(d.position - d.first, length);
                d.position = d.first + (offset < 0 ? offset + length : offset);
            } else if (d.position < 0 || d.position >= d.frames) {
                d.playing = false;
                d.position = 0;
            }
        }
        for (unsigned ch = 0; ch < 4; ++ch) out[ch] = ceiling(bus[ch]);
    }
}
