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
// Device adapter. Exactly one serialized producer and one render owner.
#include <atomic>
#include <algorithm>

enum Operation { Load, Transport, Seek, Mix, Loop, Cross, Master };
struct Command {
    unsigned op, id;
    double a, b;
    const float* pcm;
};
struct Device {
    Mixer mixer;
    unsigned channels, master;
    int phones;
    float gain{1};
    Command command{};
    std::atomic<unsigned> pending{}, blocks{};
    std::atomic<uint64_t> states[99]{};
};
static_assert(std::atomic<unsigned>::is_always_lock_free &&
              std::atomic<uint64_t>::is_always_lock_free);
API Device* device_create(unsigned rate, unsigned channels, unsigned master, int phones) {
    if (rate < 8000 || rate > 384000 || channels < 2 || channels > 256 ||
        master >= channels-1 || master%2 || phones < -1 ||
        (phones >= 0 && (unsigned(phones)>=channels-1 || phones%2 || unsigned(phones)==master)))
        return nullptr;
    return new Device{Mixer{{},rate},channels,master,phones};
}
API void device_destroy(Device* d) { delete d; }
API void device_submit(Device* d,unsigned op,unsigned id,double a,double b,const float* pcm) {
    d->command={op,id,a,b,pcm};
    d->pending.store(1,std::memory_order_release);
}
API unsigned device_pending(Device* d) { return d->pending.load(std::memory_order_acquire); }
API unsigned device_blocks(Device* d) { return d->blocks.load(std::memory_order_relaxed); }
API uint64_t device_state(Device* d,unsigned id) { return d->states[id].load(); }

// PortAudio PaStreamCallback ABI (cdecl). No dependency on Python or its GIL.
API int device_callback(const void*, void* output, unsigned long count, const void*,
                        unsigned long, void* userdata) {
    auto* d=static_cast<Device*>(userdata);
    auto* m=&d->mixer;
    const bool applied=d->pending.load(std::memory_order_acquire)!=0;
    if (applied) {
        const auto c=d->command;
        switch(c.op) {
        case Load: {
            auto old=m->decks[c.id];
            deck_load(m,c.id,c.pcm,unsigned(c.a),unsigned(c.b));
            deck_mix(m,c.id,old.trim,old.level,old.cue);
            break;
        }
        case Transport: deck_transport(m,c.id,c.a!=0,c.b); break;
        case Seek: deck_seek(m,c.id,c.a); break;
        case Mix: deck_mix(m,c.id,1,float(c.a),c.b!=0); break;
        case Loop: deck_loop(m,c.id,unsigned(c.a),unsigned(c.b)); break;
        case Cross: mixer_crossfade(m,float(c.a),true); break;
        case Master: d->gain=float(c.a); break;
        }
    }
    auto* out=static_cast<float*>(output);
    while(count) {
        float buses[256];
        unsigned n=unsigned(std::min(count,64ul));
        mixer_render(m,buses,n);
        for(unsigned i=0;i<n;++i,out+=d->channels) {
            std::fill_n(out,d->channels,0.f);
            for(unsigned ch=0;ch<2;++ch) {
                out[d->master+ch]=buses[i*4+ch]*d->gain;
                if(d->phones>=0) out[d->phones+ch]=buses[i*4+2+ch];
            }
        }
        count-=n;
    }
    for(unsigned i=0;i<99;++i) {
        const auto& deck=m->decks[i];
        d->states[i].store((uint64_t(deck.position)<<1)|deck.playing,std::memory_order_relaxed);
    }
    d->blocks.fetch_add(1,std::memory_order_relaxed);
    if(applied) d->pending.store(0,std::memory_order_release);
    return 0;
}
