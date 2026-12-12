#pragma once
#include "Engine.h"
#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_events/juce_events.h>

// One render producer and one disk-writing consumer. Disk stalls are counted.
class Recorder final : private juce::Thread {
public:
  Recorder() : Thread("Mix writer") {}
  ~Recorder() override { finish(); }
  bool start(const juce::File &path, double rate) {
    if (isThreadRunning() || rate <= 0)
      return false;
    auto stream = path.createOutputStream();
    if (!stream || !stream->setPosition(0) || stream->truncate().failed())
      return false;
    juce::FlacAudioFormat flac;
    juce::WavAudioFormat wav;
    juce::AudioFormat &format = path.hasFileExtension("flac")
                                    ? static_cast<juce::AudioFormat &>(flac)
                                    : static_cast<juce::AudioFormat &>(wav);
    writer.reset(format.createWriterFor(stream.get(), rate, 2, 24, {}, 0));
    if (!writer)
      return false;
    stream.release();
    lost.store(0);
    failed.store(false);
    head.store(0);
    tail.store(0);
    startThread();
    recording.store(true);
    return true;
  }
  void append(float l, float r) noexcept {
    if (!recording.load())
      return;
    // A late producer must finish before stop drains and closes the writer.
    inside.store(true);
    if (recording.load()) {
      auto h = head.load();
      auto next = (h + 1) % capacity;
      if (next == tail.load())
        lost.fetch_add(1);
      else {
        frames[h] = {l, r};
        head.store(next);
      }
    }
    inside.store(false);
  }
  void finish() {
    recording.store(false);
    while (inside.load())
      juce::Thread::yield();
    signalThreadShouldExit();
    notify();
    waitForThreadToExit(-1);
    writer.reset();
  }
  std::atomic<bool> recording{false}, failed{false};
  std::atomic<unsigned> lost{0};

private:
  static constexpr size_t capacity = 131072;
  std::vector<std::array<float, 2>> frames =
      std::vector<std::array<float, 2>>(capacity);
  std::atomic<size_t> head{0}, tail{0};
  std::atomic<bool> inside{false};
  std::unique_ptr<juce::AudioFormatWriter> writer;
  void run() override {
    juce::AudioBuffer<float> block(2, 1024);
    do {
      size_t t = tail.load(), end = head.load();
      int n = 0;
      while (t != end && n < block.getNumSamples()) {
        block.setSample(0, n, frames[t][0]);
        block.setSample(1, n, frames[t][1]);
        ++n;
        t = (t + 1) % capacity;
      }
      tail.store(t);
      if (n && !writer->writeFromAudioSampleBuffer(block, 0, n))
        failed.store(true);
      if (!n)
        wait(4);
    } while (!threadShouldExit() || tail.load() != head.load());
  }
};
