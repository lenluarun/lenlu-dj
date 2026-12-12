#include "Analyzer.h"
#include "Channel.h"
#include "Controllers.h"
#include "Effects.h"
#include "Engine.h"
#include "Library.h"
#include "Mixer.h"
#include "Recorder.h"
#include "SamplerPanel.h"
#include "Stage.h"
#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_opengl/juce_opengl.h>
#include <vector>

// Each source has a bounded stereo cache and a decoder thread that owns its
// reader.
class Source final : private juce::Thread {
public:
  explicit Source(std::unique_ptr<juce::AudioFormatReader> reader)
      : Thread("Track read-ahead"), format(std::move(reader)),
        rate(format->sampleRate), length(format->lengthInSamples) {
    startThread();
  }
  ~Source() override {
    signalThreadShouldExit();
    notify();
    waitForThreadToExit(-1);
  }
  StreamCache cache;
  std::string path;
  Pads::Bank initial{};

private:
  std::unique_ptr<juce::AudioFormatReader> format;

public:
  const double rate;
  const int64_t length;

private:
  void run() override {
    while (!threadShouldExit()) {
      cache.fill([this](int64_t start, StreamCache::Page &p) {
        float *channels[]{p[0].data(), p[1].data()};
        juce::AudioBuffer<float> buffer(channels, 2, StreamCache::frames);
        buffer.clear();
        if (start < length)
          format->read(&buffer, 0, StreamCache::frames, start, true, true);
      });
      wait(3);
    }
  }
};

// JUCE builds thumbnail data on its background thread. The OpenGL context
// composites the view.
class Waveform final : public juce::Component {
public:
  Waveform(juce::AudioFormatManager &formats, juce::AudioThumbnailCache &cache)
      : thumbnail(512, formats, cache) {}
  void load(const juce::File &file) {
    thumbnail.setSource(new juce::FileInputSource(file));
  }
  void paint(juce::Graphics &g) override {
    g.fillAll(juce::Colour(0xff101a21));
    g.setColour(juce::Colour(0xff59d9d3));
    if (thumbnail.getTotalLength() > 0)
      thumbnail.drawChannels(g, getLocalBounds(), 0, thumbnail.getTotalLength(),
                             1);
    g.setColour(juce::Colours::white);
    g.drawVerticalLine(int(progress * getWidth()), 0, float(getHeight()));
  }
  void mouseDown(const juce::MouseEvent &event) override { mouseDrag(event); }
  void mouseDrag(const juce::MouseEvent &event) override {
    if (onSeek)
      onSeek(std::clamp(double(event.x) / std::max(1, getWidth()), 0., 1.));
  }
  double progress = 0;
  std::function<void(double)> onSeek;

private:
  juce::AudioThumbnail thumbnail;
};

enum class Op {
  load,
  play,
  seek,
  pitch,
  level,
  reverse,
  cue,
  clearPad,
  undoPad,
  redoPad,
  loop,
  bpm,
  downbeat,
  quantize,
  sync,
  jump,
  pfl,
  cross,
  master,
  booth,
  blend,
  split,
  curve,
  assign,
  bass,
  mid,
  high,
  echo,
  trim,
  filter,
  shift,
  insert,
  wet
};
struct Change {
  Op op{};
  int deck{};
  double value{};
  Source *source{};
};
struct Voice {
  Source *source{};
  double frame{}, pitch{1}, level{0.8}, direction{1}, begin{}, end{};
  BeatGrid grid;
  Pads pads;
  bool playing{}, quantized{true}, pfl{};
};

// The callback alone mutates voices. The message thread owns every source
// lifetime.
class Console final : public juce::Component,
                      private juce::AudioIODeviceCallback,
                      private juce::Timer {
public:
  Console() {
    formats.registerBasicFormats();
    show(sampler);
    for (int i = 0; i < 4; ++i) {
      auto &row = rows[i];
      row.wave = std::make_unique<Waveform>(formats, thumbnailCache);
      show(*row.wave);
      row.wave->onSeek = [this, i](double v) { submit({Op::seek, i, v}); };
      int band = 0;
      for (auto &control : row.tone) {
        const auto op = std::array<Op, 6>{Op::bass, Op::mid,  Op::high,
                                          Op::echo, Op::trim, Op::filter}[band];
        control.setTextValueSuffix(std::array<juce::String, 6>{
            " Low", " Mid", " High", " Echo", " Trim", " Filter"}[band]);
        slider(control, band == 5 ? -1 : 0, band == 3 || band == 5 ? 1 : 2,
               band == 3 || band == 5 ? 0 : 1,
               [this, i, op](double v) { submit({op, i, v}); });
        control.setTextBoxStyle(juce::Slider::TextBoxRight, false, 82, 22);
        control.setDoubleClickReturnValue(true,
                                          band == 3 || band == 5 ? 0. : 1.);
        ++band;
      }
      row.title.setText("Deck " + juce::String(i + 1),
                        juce::dontSendNotification);
      show(row.title);
      show(row.undo);
      show(row.redo);
      bind(row.undo, i, Op::undoPad);
      bind(row.redo, i, Op::redoPad);
      show(row.side);
      row.side.addItemList({"A", "B", "Thru"}, 1);
      row.side.setSelectedId(i % 2 + 1, juce::dontSendNotification);
      row.side.onChange = [this, i] {
        submit({Op::assign, i, double(rows[i].side.getSelectedItemIndex())});
      };
      show(row.beats);
      row.beats.addItemList({"1/32 beat", "1/16 beat", "1/8 beat", "1/4 beat",
                             "1/2 beat", "1 beat", "2 beats", "4 beats",
                             "8 beats", "16 beats", "32 beats"},
                            1);
      row.beats.setSelectedId(8);
      show(row.meter);
      row.meter.setTextToDisplay(" ");
      row.meter.setColour(juce::ProgressBar::foregroundColourId,
                          juce::Colour(0xff59d9d3));
      show(row.load);
      show(row.play);
      show(row.back);
      show(row.loop);
      show(row.sync);
      show(row.pfl);
      show(row.grid);
      show(row.gridEdit);
      row.gridEdit.addItemList({"BPM x2", "BPM /2", "Grid -10 ms",
                                "Grid +10 ms", "Pitch +/-8%", "Pitch +/-16%",
                                "Pitch +/-50%"},
                               1);
      row.gridEdit.setTextWhenNothingSelected("Grid / pitch");
      row.gridEdit.onChange = [this, i] {
        auto &r = rows[i];
        int id = r.gridEdit.getSelectedId();
        if (id == 1 || id == 2)
          r.bpm.setValue(r.bpm.getValue() * (id == 1 ? 2. : .5));
        else if (id == 3 || id == 4)
          submit({Op::shift, i, id == 3 ? -10. : 10.});
        else if (id >= 5) {
          double range = id == 5 ? 8 : id == 6 ? 16 : 50;
          r.pitch.setRange(-range, range);
          submit({Op::pitch, i, 1 + r.pitch.getValue() / 100});
        }
        r.gridEdit.setSelectedId(0, juce::dontSendNotification);
      };
      show(row.quant);
      show(row.jump);
      show(row.bpm);
      row.load.onClick = [this, i] { open(i); };
      bind(row.play, i, Op::play);
      bind(row.back, i, Op::reverse);
      auto length = [this, i] {
        return std::ldexp(1., rows[i].beats.getSelectedId() - 6);
      };
      row.loop.onClick = [this, i, length] { submit({Op::loop, i, length()}); };
      show(row.rewind);
      row.rewind.onClick = [this, i, length] {
        submit({Op::jump, i, -length()});
      };
      row.jump.onClick = [this, i, length] { submit({Op::jump, i, length()}); };
      bind(row.sync, i, Op::sync);
      bind(row.pfl, i, Op::pfl);
      bind(row.grid, i, Op::downbeat);
      bind(row.quant, i, Op::quantize);

      slider(row.pitch, -50, 50, 0,
             [this, i](double v) { submit({Op::pitch, i, 1 + v / 100}); });
      slider(row.level, 0, 1, .8,
             [this, i](double v) { submit({Op::level, i, v}); });
      slider(row.seek, 0, 1, 0,
             [this, i](double v) { submit({Op::seek, i, v}); });
      slider(row.bpm, 40, 260, 120,
             [this, i](double v) { submit({Op::bpm, i, v}); });
      row.pitch.setTextValueSuffix("%");
      row.bpm.setTextValueSuffix(" BPM");
      row.bpm.setTextBoxStyle(juce::Slider::TextBoxRight, false, 92, 22);
      row.pitch.setTextBoxStyle(juce::Slider::TextBoxRight, false, 72, 22);
      row.pitch.setName("Pitch percent");
      row.level.setName("Channel level");
      row.seek.setName("Track position");
      row.bpm.setName("Grid BPM");
      for (int k = 0; k < 8; ++k) {
        auto &pad = row.cues[k];
        pad.setButtonText(juce::String(k + 1));
        show(pad);
        pad.onClick = [this, i, k] {
          submit({juce::ModifierKeys::getCurrentModifiers().isShiftDown()
                      ? Op::clearPad
                      : Op::cue,
                  i, double(k)});
        };
      }
    }
    slider(cross, 0, 1, .5, [this](double v) { submit({Op::cross, 0, v}); });
    cross.setName("Crossfader");
    show(curve);
    curve.addItemList({"Equal power", "Smooth", "Sharp cut"}, 1);
    curve.setSelectedId(1, juce::dontSendNotification);
    curve.onChange = [this] {
      submit({Op::curve, 0, double(curve.getSelectedItemIndex())});
    };
    show(split);
    split.onClick = [this] {
      if (submit({Op::split}))
        split.setToggleState(!split.getToggleState(),
                             juce::dontSendNotification);
    };
    slider(master, 0, 1, .85, [this](double v) { submit({Op::master, 0, v}); });
    slider(booth, 0, 1, .75, [this](double v) { submit({Op::booth, 0, v}); });
    slider(blend, 0, 1, 0, [this](double v) { submit({Op::blend, 0, v}); });
    master.setTextValueSuffix(" Master");
    booth.setTextValueSuffix(" Booth");
    blend.setTextValueSuffix(" Cue to mix");
    for (auto *control : {&master, &booth, &blend})
      control->setTextBoxStyle(juce::Slider::TextBoxRight, false, 114, 22);
    show(health);
    show(midiDevices);
    show(learn);
    show(action);
    show(osc);
    action.addItemList({"Level", "Pitch", "Play"}, 1);
    action.setSelectedId(1);
    auto midi = juce::MidiInput::getAvailableDevices();
    for (int i = 0; i < midi.size(); ++i)
      midiDevices.addItem("MIDI input " + juce::String(i + 1), i + 1);
    midiDevices.setTextWhenNothingSelected("Select MIDI input");
    midiDevices.onChange = [this, midi] {
      const auto i = midiDevices.getSelectedItemIndex();
      if (i >= 0 && !controllers.select(midi[i].identifier))
        notice("MIDI input unavailable");
    };
    learn.onClick = [this] {
      controllers.learn(
          {target.getSelectedId() - 1, action.getSelectedId() - 1});
      learn.setButtonText("Move control");
    };
    controllers.onLearn = [this] {
      learn.setButtonText("Learn MIDI");
      saveMappings();
    };
    controllers.restore(juce::JSON::parse(mappingFile()));
    controllers.onControl = [this](Controllers::Binding b, double value) {
      if (b.action == 0)
        rows[b.deck].level.setValue(value);
      if (b.action == 1)
        rows[b.deck].pitch.setValue(100 * value - 50);
      if (b.action == 2 && value > 0)
        submit({Op::play, b.deck});
    };
    osc.onClick = [this] {
      if (oscEnabled) {
        controllers.listen(false);
        oscEnabled = false;
        osc.setButtonText("Enable OSC");
        return;
      }
      juce::Component::SafePointer<Console> safe(this);
      auto options = juce::MessageBoxOptions{}
                         .withIconType(juce::MessageBoxIconType::QuestionIcon)
                         .withTitle("OSC input")
                         .withMessage("Allow compatible controllers on this "
                                      "network to adjust the decks?")
                         .withButton("Allow")
                         .withButton("Not now");
      juce::AlertWindow::showAsync(options, [safe](int result) {
        if (!safe || result != 1)
          return;
        safe->oscEnabled = safe->controllers.listen(true);
        if (safe->oscEnabled)
          safe->osc.setButtonText("Disable OSC");
        else
          safe->notice("OSC input unavailable");
      });
    };
    show(fxTarget);
    fxTarget.addItemList(
        {"Deck 1 FX", "Deck 2 FX", "Deck 3 FX", "Deck 4 FX", "Master FX"}, 1);
    fxTarget.setSelectedId(1);
    auto refreshFx = [this] {
      int i = fxTarget.getSelectedItemIndex();
      if (i < 0)
        return;
      for (size_t k = 0; k < insertButtons.size(); ++k)
        insertButtons[k].setToggleState(insertState[i][k],
                                        juce::dontSendNotification);
      wet.setValue(wetLevels[i], juce::dontSendNotification);
    };
    slider(wet, 0, 1, .5, [this](double v) {
      int i = fxTarget.getSelectedItemIndex();
      if (i >= 0 && submit({Op::wet, i, v}))
        wetLevels[i] = v;
    });
    wet.setName("Insert mix");
    fxTarget.onChange = refreshFx;
    for (size_t k = 0; k < insertButtons.size(); ++k) {
      auto &b = insertButtons[k];
      show(b);
      b.setButtonText(std::array<juce::String, 7>{"Flanger", "Phaser",
                                                  "Crusher", "Gate", "Sweep",
                                                  "Reverb", "Roll"}[k]);
      b.onClick = [this, k, refreshFx] {
        int i = fxTarget.getSelectedItemIndex();
        if (i >= 0 && submit({Op::insert, i, double(k)}))
          insertState[i][k] = !insertState[i][k];
        refreshFx();
      };
    }
    show(search);
    show(matches);
    show(target);
    show(recall);
    search.setTextToShowWhenEmpty("Search track history", juce::Colours::grey);
    for (int i = 0; i < 4; ++i)
      target.addItem("Deck " + juce::String(i + 1), i + 1);
    target.setSelectedId(1);
    search.onTextChange = [this] { refreshLibrary(); };
    recall.onClick = [this] {
      auto idx = matches.getSelectedItemIndex();
      if (idx >= 0 && idx < int(results.size()))
        loadFile(target.getSelectedId() - 1,
                 juce::File(juce::String::fromUTF8(
                     results[size_t(idx)].path.c_str())));
    };
    refreshLibrary();
    show(stageButton);
    stageButton.onClick = [this] {
      if (!stage)
        stage = std::make_unique<Stage>(peaks);
      stage->setVisible(true);
      stage->toFront(true);
    };
    show(record);
    record.onClick = [this] {
      if (recorder.recording.load()) {
        recorder.finish();
        record.setButtonText("Record mix");
        if (recorder.failed || recorder.lost.load() > 0)
          juce::AlertWindow::showMessageBoxAsync(
              juce::MessageBoxIconType::WarningIcon, "Recording interrupted",
              "Audio could not be written continuously.");
        return;
      }
      chooser = std::make_unique<juce::FileChooser>(
          "Record master mix",
          juce::File::getSpecialLocation(juce::File::userMusicDirectory)
              .getChildFile("Lenlu Mix.wav"),
          "*.wav;*.flac");
      chooser->launchAsync(
          juce::FileBrowserComponent::saveMode |
              juce::FileBrowserComponent::canSelectFiles |
              juce::FileBrowserComponent::warnAboutOverwriting,
          [this](const auto &fc) {
            auto f = fc.getResult();
            if (f == juce::File{})
              return;
            auto *dev = deviceManager.getCurrentAudioDevice();
            if (dev && recorder.start(f, dev->getCurrentSampleRate()))
              record.setButtonText("Stop recording");
            else
              juce::AlertWindow::showMessageBoxAsync(
                  juce::MessageBoxIconType::WarningIcon,
                  "Recording unavailable",
                  "Check the audio output and recording destination.");
          });
    };
    show(device);
    device.onClick = [this] {
      juce::DialogWindow::LaunchOptions box;
      box.content.setOwned(new juce::AudioDeviceSelectorComponent(
          deviceManager, 0, 0, 2, 6, true, true, true, false));
      box.content->setSize(560, 420);
      box.dialogTitle = "Audio outputs";
      box.dialogBackgroundColour = juce::Colours::darkgrey;
      box.launchAsync();
    };
    gpu.attachTo(*this);
    setSize(1100, 900);
    deviceManager.initialiseWithDefaultDevices(0, 2);
    deviceManager.addAudioCallback(this);
    startTimerHz(60);
  }
  ~Console() override {
    gpu.detach();
    stopTimer();
    deviceManager.removeAudioCallback(this);
    deviceManager.closeAudioDevice();
    drainPads();
    while (workers.getNumJobs() > 0)
      juce::Thread::sleep(2);
  }
  void audioDeviceAboutToStart(juce::AudioIODevice *dev) override {
    sampleRate = dev->getCurrentSampleRate();
    const auto sr = sampleRate;
    mixer.prepare(sr);
    for (auto &channel : channels)
      channel.prepare(sr);
    for (auto &rack : racks)
      rack.prepare(sr);
  }
  void audioDeviceStopped() override { recorder.finish(); }
  void audioDeviceIOCallbackWithContext(
      const float *const *, int, float *const *outputs, int numOutputs,
      int count, const juce::AudioIODeviceCallbackContext &) override {
    Change c;
    while (commands.pop(c))
      apply(c);
    for (int ch = 0; ch < numOutputs; ++ch)
      if (outputs[ch])
        std::fill_n(outputs[ch], count, 0.f);
    for (int i = 0; i < 4; ++i) {
      auto &v = voices[i];
      auto *src = v.source;
      float peak = 0;
      flags[i].store(int(v.playing) | (int(v.direction < 0) << 1) |
                     (int(v.end > v.begin) << 2) | (int(v.pfl) << 3) |
                     (int(v.quantized) << 4));
      if (!src)
        continue;
      src->cache.wanted.store(static_cast<int64_t>(v.frame));
      const auto gain = float(v.level) * mixer.gain(sides[i]);
      src->cache.wrap.store(v.end > v.begin
                                ? int64_t(v.direction > 0 ? v.begin : v.end - 1)
                                : -1);
      for (int n = 0; n < count && v.playing; ++n) {
        float l = 0, r = 0, l2 = 0, r2 = 0;
        auto at = static_cast<int64_t>(v.frame);
        auto next = std::min(at + 1, src->length - 1);
        if (v.direction > 0 && v.end > v.begin && next >= v.end)
          next = static_cast<int64_t>(v.begin);
        if (!src->cache.sample(at, l, r) || !src->cache.sample(next, l2, r2)) {
          misses.fetch_add(1);
          continue;
        }
        auto fraction = static_cast<float>(v.frame - at);
        l += (l2 - l) * fraction;
        r += (r2 - r) * fraction;
        channels[i].process(l, r, v.grid.bpm * v.pitch);
        racks[i].process(l, r, v.grid.bpm * v.pitch);
        peak = std::max(peak, std::max(std::abs(l), std::abs(r)) * gain);
        const auto pos = n;
        for (int ch = 0; ch < std::min(2, numOutputs); ++ch)
          if (outputs[ch])
            outputs[ch][pos] += (ch == 0 ? l : r) * gain;
        if (v.pfl && numOutputs >= 4) {
          if (outputs[2])
            outputs[2][pos] += l;
          if (outputs[3])
            outputs[3][pos] += r;
        }
        v.frame += v.direction * v.pitch * src->rate / sampleRate;
        if (v.end > v.begin && (v.frame < v.begin || v.frame >= v.end)) {
          auto span = v.end - v.begin;
          v.frame = v.begin +
                    std::fmod(std::fmod(v.frame - v.begin, span) + span, span);
        } else if (v.frame < 0 || v.frame >= src->length) {
          v.frame = 0;
          v.playing = false;
        }
      }
      int mask = 0;
      for (int k = 0; k < 8; ++k) {
        auto &m = v.pads.bank[k];
        if (m.start >= 0)
          mask |= 1 << k;
        if (m.end > 0)
          mask |= 1 << (8 + k);
      }
      padMasks[i].store(mask);
      peaks[i].store(static_cast<int>(1000 * std::min(1.f, peak)));
      positions[i].store(static_cast<int>(10000 * v.frame / src->length));
    }
    if (numOutputs >= 2 && outputs[0] && outputs[1]) {
      sampler.engine.render(outputs[0], outputs[1], count, sampleRate);
      for (int n = 0; n < count; ++n) {
        racks[4].process(outputs[0][n], outputs[1][n],
                         voices[0].grid.bpm * voices[0].pitch);
        mixer.route(outputs, numOutputs, n);
      }
    }
    for (int ch = 0; ch < numOutputs; ++ch) {
      auto *samples = outputs[ch];
      if (!samples)
        continue;
      for (int n = 0; n < count; ++n)
        samples[n] = std::clamp(samples[n], -1.f, 1.f);
    }
    if (numOutputs >= 2 && outputs[0] && outputs[1] &&
        recorder.recording.load())
      for (int n = 0; n < count; ++n)
        recorder.append(outputs[0][n], outputs[1][n]);
  }
  void resized() override {
    auto area = getLocalBounds().reduced(8);
    auto hw = area.removeFromTop(28);
    midiDevices.setBounds(hw.removeFromLeft(150));
    action.setBounds(hw.removeFromLeft(100));
    learn.setBounds(hw.removeFromLeft(130));
    osc.setBounds(hw.removeFromRight(130));
    health.setBounds(hw);
    auto fx = area.removeFromTop(28);
    fxTarget.setBounds(fx.removeFromLeft(110));
    wet.setBounds(fx.removeFromRight(110));
    int fw = fx.getWidth() / 7;
    for (auto &btn : insertButtons)
      btn.setBounds(fx.removeFromLeft(fw).reduced(1));
    auto lib = area.removeFromTop(28);
    search.setBounds(lib.removeFromLeft(200));
    target.setBounds(lib.removeFromRight(100));
    recall.setBounds(lib.removeFromRight(100));
    matches.setBounds(lib);
    sampler.setBounds(area.removeFromTop(26));
    auto bus = area.removeFromBottom(28);
    curve.setBounds(bus.removeFromLeft(130));
    split.setBounds(bus.removeFromRight(90));
    auto bw = bus.getWidth() / 3;
    for (auto *control : {&master, &booth, &blend})
      control->setBounds(bus.removeFromLeft(bw));
    auto footer = area.removeFromBottom(32);
    device.setBounds(footer.removeFromRight(120));
    record.setBounds(footer.removeFromRight(130));
    stageButton.setBounds(footer.removeFromRight(100));
    cross.setBounds(footer);
    const int h = area.getHeight() / 4;
    for (auto &r : rows) {
      auto strip = area.removeFromTop(h).reduced(3);
      auto header = strip.removeFromTop(22);
      r.side.setBounds(header.removeFromRight(80));
      r.beats.setBounds(header.removeFromRight(115));
      r.gridEdit.setBounds(header.removeFromRight(120));
      r.meter.setBounds(header.removeFromRight(100).reduced(6, 6));
      r.redo.setBounds(header.removeFromRight(60));
      r.undo.setBounds(header.removeFromRight(60));
      r.title.setBounds(header);
      r.wave->setBounds(strip.removeFromTop(std::max(12, h - 135)));
      auto controls = strip.removeFromTop(26);
      for (auto *btn : {&r.load, &r.play, &r.back, &r.loop, &r.sync, &r.pfl,
                        &r.grid, &r.quant, &r.rewind, &r.jump})
        btn->setBounds(
            controls.removeFromLeft(std::max(48, (getWidth() - 22) / 10))
                .reduced(1));
      auto sliders = strip.removeFromTop(24);
      int width = sliders.getWidth() / 4;
      for (auto *s : {&r.seek, &r.pitch, &r.level, &r.bpm})
        s->setBounds(sliders.removeFromLeft(width));
      auto tone = strip.removeFromTop(24);
      int tw = tone.getWidth() / 6;
      for (auto &band : r.tone)
        band.setBounds(tone.removeFromLeft(tw));
      auto pads = strip.removeFromTop(24);
      int w = pads.getWidth() / 8;
      for (auto &pad : r.cues)
        pad.setBounds(pads.removeFromLeft(w).reduced(1));
    }
  }

private:
  struct Row {
    double peak = 0;
    juce::ProgressBar meter{peak};
    juce::ComboBox side, beats, gridEdit;
    juce::TextButton undo{"Undo"}, redo{"Redo"};
    juce::Label title;
    juce::TextButton load{"Load"}, play{"Play / pause"}, back{"Reverse"},
        loop{"Loop"}, sync{"Sync"}, pfl{"Cue bus"}, grid{"Downbeat"},
        quant{"Quantize"}, rewind{"Jump -"}, jump{"Jump +"};
    std::array<juce::TextButton, 8> cues;
    juce::Slider seek, pitch, level, bpm;
    std::array<juce::Slider, 6> tone;
    std::unique_ptr<Waveform> wave;
  };
  std::array<std::atomic<int>, 4> peaks{};
  std::unique_ptr<Stage> stage;
  juce::TextButton stageButton{"Stage"};
  Recorder recorder;
  juce::TextButton record{"Record mix"};
  juce::AudioDeviceManager deviceManager;
  juce::AudioFormatManager formats;
  juce::AudioThumbnailCache thumbnailCache{12};
  juce::OpenGLContext gpu;
  std::array<Channel, 4> channels;
  std::array<EffectRack, 5> racks;
  juce::ComboBox fxTarget;
  juce::Slider wet;
  std::array<juce::TextButton, 7> insertButtons;
  std::array<std::array<bool, 7>, 5> insertState{};
  std::array<double, 5> wetLevels{{.5, .5, .5, .5, .5}};
  std::array<Row, 4> rows;
  std::array<Voice, 4> voices{};
  std::array<std::atomic<int>, 4> positions{};
  std::array<std::atomic<Source *>, 4> active{};
  std::array<std::shared_ptr<Source>, 4> current{};
  std::vector<std::shared_ptr<Source>> retired;
  Mailbox<Change, 256> commands;
  struct PadEdit {
    Source *source{};
    size_t index{};
    Marker marker{};
  };
  Mailbox<PadEdit, 512> edits;
  std::atomic<bool> saveError{false};
  std::array<std::atomic<int>, 4> padMasks{};
  void drainPads() {
    PadEdit edit;
    while (edits.pop(edit)) {
      workers.addJob([this, path = edit.source->path, index = edit.index,
                      marker = edit.marker] {
        try {
          Library(dbPath()).store(path, index, marker);
        } catch (const std::exception &) {
          saveError.store(true);
        }
      });
    }
  }
  juce::ThreadPool workers{1};
  SamplerPanel sampler{formats, workers};
  Mixer mixer;
  std::array<Mixer::Side, 4> sides{
      {Mixer::left, Mixer::right, Mixer::left, Mixer::right}};
  std::array<std::atomic<int>, 4> flags{};
  juce::Slider cross, master, booth, blend;
  juce::ComboBox curve;
  juce::TextButton split{"Split cue"};
  juce::TextButton device{"Audio outputs"};
  std::unique_ptr<juce::FileChooser> chooser;
  std::atomic<unsigned> misses{0};
  double sampleRate{48000};
  void show(juce::Component &c) { addAndMakeVisible(c); }
  bool submit(Change c) {
    if (commands.push(c))
      return true;
    juce::AlertWindow::showMessageBoxAsync(
        juce::MessageBoxIconType::WarningIcon, "Control busy",
        "Try the control again.");
    return false;
  }
  void bind(juce::TextButton &b, int i, Op op, double value = 0) {
    b.onClick = [this, i, op, value] { submit({op, i, value}); };
  }
  template <class F>
  void slider(juce::Slider &s, double lo, double hi, double initial,
              F callback) {
    show(s);
    s.setRange(lo, hi);
    s.setNumDecimalPlacesToDisplay(2);
    s.setValue(initial);
    s.setTextBoxStyle(juce::Slider::TextBoxRight, false, 54, 22);
    s.onValueChange = [&s, callback] { callback(s.getValue()); };
  }
  void apply(Change c) noexcept {
    if (c.op == Op::wet) {
      racks[c.deck].setWet(float(c.value));
      return;
    }
    if (c.op == Op::insert) {
      racks[c.deck].toggle(size_t(c.value));
      return;
    }
    switch (c.op) {
    case Op::master:
      mixer.master = c.value;
      return;
    case Op::booth:
      mixer.booth = c.value;
      return;
    case Op::blend:
      mixer.cueMix = c.value;
      return;
    case Op::split:
      mixer.split = !mixer.split;
      return;
    case Op::curve:
      mixer.curve = static_cast<Mixer::Curve>(int(c.value));
      return;
    case Op::assign:
      sides[c.deck] = static_cast<Mixer::Side>(int(c.value));
      return;
    default:
      break;
    }
    auto &v = voices[c.deck];
    if (c.op == Op::load) {
      Voice fresh;
      fresh.level = v.level;
      fresh.pitch = v.pitch;
      fresh.pfl = v.pfl;
      fresh.quantized = v.quantized;
      v = fresh;
      v.source = c.source;
      v.pads.bank = c.source->initial;
      v.grid.rate = c.source->rate;
      active[c.deck].store(c.source);
      return;
    }
    if (c.op == Op::cross) {
      mixer.cross = c.value;
      return;
    }
    if (c.op == Op::level) {
      v.level = c.value;
      return;
    }
    if (c.op == Op::pitch) {
      v.pitch = c.value;
      return;
    }
    if (c.op == Op::trim) {
      channels[c.deck].trim = float(c.value);
      return;
    }
    if (c.op == Op::filter) {
      channels[c.deck].setFilter(float(c.value));
      return;
    }
    if (c.op == Op::echo) {
      channels[c.deck].wet = float(c.value);
      return;
    }
    if (c.op == Op::bass || c.op == Op::mid || c.op == Op::high) {
      channels[c.deck].gain[int(c.op) - int(Op::bass)] = float(c.value);
      return;
    }
    if (c.op == Op::pfl) {
      v.pfl = !v.pfl;
      return;
    }
    if (c.op == Op::quantize) {
      v.quantized = !v.quantized;
      return;
    }
    if (!v.source)
      return;
    const double last = double(v.source->length - 1);
    const double point =
        std::clamp(v.quantized ? v.grid.snap(v.frame) : v.frame, 0., last);
    switch (c.op) {
    case Op::play:
      v.playing = !v.playing;
      break;
    case Op::reverse:
      v.direction = -v.direction;
      break;
    case Op::seek:
      v.frame = c.value * last;
      v.end = 0;
      break;
    case Op::jump:
      v.frame = std::clamp(v.frame + c.value * v.grid.beat(), 0., last);
      v.end = 0;
      break;

    case Op::bpm:
      v.grid.bpm = c.value;
      break;
    case Op::shift:
      v.grid.origin += c.value * v.grid.rate * .001;
      break;
    case Op::downbeat:
      v.grid.origin = v.frame;
      break;

    case Op::undoPad:
    case Op::redoPad:
    case Op::clearPad:
    case Op::cue: {
      auto k = size_t(c.value);
      if (c.op == Op::undoPad || c.op == Op::redoPad) {
        if (!v.pads.step(c.op == Op::redoPad, k))
          break;
      } else if (c.op == Op::clearPad) {
        if (v.pads.bank[k].start < 0)
          break;
        v.pads.write(k, {});
      } else if (v.pads.bank[k].start < 0) {
        v.pads.write(k, v.end > v.begin ? Marker{v.begin, v.end}
                                        : Marker{point, 0});
      } else {
        const auto &m = v.pads.bank[k];
        v.frame = v.begin = m.start;
        v.end = m.end;
        break;
      }
      if (!edits.push({v.source, k, v.pads.bank[k]}))
        saveError.store(true);
      break;
    }
    case Op::loop:
      if (v.end > v.begin)
        v.end = 0;
      else {
        v.begin = point;
        v.frame = point;
        v.end = std::min(last + 1, point + c.value * v.grid.beat());
      }
      break;
    case Op::sync:
      for (auto &other : voices)
        if (&other != &v && other.playing) {
          v.pitch = other.grid.bpm * other.pitch / v.grid.bpm;
          const double beats =
              (other.frame - other.grid.origin) / other.grid.beat();
          v.frame = std::clamp(v.grid.snap(v.frame) +
                                   (beats - std::round(beats)) * v.grid.beat(),
                               0., last);
          v.end = 0;
          break;
        }
      break;
    default:
      break;
    }
  }
  static void notice(const juce::String &title) {
    juce::AlertWindow::showMessageBoxAsync(
        juce::MessageBoxIconType::WarningIcon, title,
        "Check the selected connection and try again.");
  }
  static juce::File mappingFile() {
    return juce::File::getSpecialLocation(
               juce::File::userApplicationDataDirectory)
        .getChildFile("Lenlu Workstation")
        .getChildFile("mappings.json");
  }
  void saveMappings() {
    auto file = mappingFile();
    file.getParentDirectory().createDirectory();
    if (!file.replaceWithText(juce::JSON::toString(controllers.save())))
      notice("Could not save controller mappings");
  }
  Controllers controllers;
  juce::Label health;
  int healthTick = 0;
  juce::ComboBox midiDevices, action;
  juce::TextButton learn{"Learn MIDI"}, osc{"Enable OSC"};
  bool oscEnabled = false;
  juce::TextEditor search;
  juce::ComboBox matches, target;
  juce::TextButton recall{"Load selected"};
  std::vector<Library::Track> results;
  unsigned queryVersion = 0;
  static std::string dbPath() {
    auto dir =
        juce::File::getSpecialLocation(juce::File::userApplicationDataDirectory)
            .getChildFile("Lenlu Workstation");
    if (dir.createDirectory().failed())
      throw std::runtime_error("Library unavailable");
    return dir.getChildFile("media.sqlite").getFullPathName().toStdString();
  }
  void refreshLibrary() {
    const auto version = ++queryVersion;
    juce::Component::SafePointer<Console> safe(this);
    workers.addJob([safe, version, term = search.getText().toStdString()] {
      try {
        auto tracks = Library(dbPath()).search(term);
        juce::MessageManager::callAsync(
            [safe, version, tracks = std::move(tracks)] {
              if (!safe || safe->queryVersion != version)
                return;
              safe->results = tracks;
              safe->matches.clear();
              int item = 0;
              for (const auto &t : tracks)
                safe->matches.addItem(juce::String::fromUTF8(t.title.c_str()),
                                      ++item);
              if (item)
                safe->matches.setSelectedId(1);
            });
      } catch (const std::exception &) {
        juce::MessageManager::callAsync([safe] {
          if (safe)
            juce::AlertWindow::showMessageBoxAsync(
                juce::MessageBoxIconType::WarningIcon, "Library unavailable",
                "The media catalogue could not be opened.");
        });
      }
    });
  }
  void open(int i) {
    chooser = std::make_unique<juce::FileChooser>("Load a track");
    chooser->launchAsync(juce::FileBrowserComponent::openMode |
                             juce::FileBrowserComponent::canSelectFiles,
                         [this, i](const auto &fc) {
                           auto file = fc.getResult();
                           if (file.existsAsFile())
                             loadFile(i, file);
                         });
  }
  static double analyzeTempo(juce::AudioFormatReader &reader,
                             std::string &key) {
    KeyAnalyzer keys;
    std::vector<float> excerpt;
    const int hop = std::max(1, juce::roundToInt(reader.sampleRate / 100.0));
    const auto limit = std::min<int64_t>(reader.lengthInSamples, hop * 4500LL);
    juce::AudioBuffer<float> buffer(1, hop);
    double previous = 0;
    std::vector<double> onset;
    for (int64_t offset = 0; offset + hop <= limit; offset += hop) {
      if (!reader.read(&buffer, 0, hop, offset, true, false))
        break;
      // One quarter second every two seconds, reusing the tempo pass.
      if ((offset / hop) % 200 < 25) {
        auto *data = buffer.getReadPointer(0);
        excerpt.insert(excerpt.end(), data, data + hop);
        if (excerpt.size() == size_t(hop) * 25) {
          keys.add(excerpt.data(), int(excerpt.size()), reader.sampleRate);
          excerpt.clear();
        }
      }
      const auto energy = std::log1p(100 * buffer.getRMSLevel(0, 0, hop));
      onset.push_back(std::max(0., double(energy) - previous));
      previous = energy;
    }
    key = keys.label();
    return estimateTempo(onset);
  }
  void loadFile(int i, const juce::File &file) {
    juce::Component::SafePointer<Console> safe(this);
    workers.addJob([this, file, i, safe] {
      std::unique_ptr<juce::AudioFormatReader> reader(
          formats.createReaderFor(file));
      std::string key;
      const auto bpm = reader ? analyzeTempo(*reader, key) : 0.;
      auto src = reader && reader->lengthInSamples > 0
                     ? std::make_shared<Source>(std::move(reader))
                     : nullptr;
      if (src)
        src->path = file.getFullPathName().toStdString();
      bool saved = true;
      try {
        if (src) {
          Library db(dbPath());
          src->initial = db.pads(src->path, double(src->length));
          db.remember(
              {file.getFileNameWithoutExtension().toStdString(), src->path});
        }
      } catch (const std::exception &) {
        saved = false;
      }
      juce::MessageManager::callAsync([safe, i, src, file, saved, bpm, key] {
        if (!safe)
          return;
        if (!src) {
          juce::AlertWindow::showMessageBoxAsync(
              juce::MessageBoxIconType::WarningIcon, "Track unavailable",
              "Select a supported audio file.");
          return;
        }
        if (!safe->submit({Op::load, i, 0, src.get()}))
          return;
        if (safe->current[i])
          safe->retired.push_back(safe->current[i]);
        if (saved)
          safe->refreshLibrary();
        else
          juce::AlertWindow::showMessageBoxAsync(
              juce::MessageBoxIconType::WarningIcon, "Library unavailable",
              "Track history could not be saved.");
        safe->current[i] = src;
        safe->rows[i].bpm.setValue(bpm > 0 ? bpm : 120.,
                                   juce::sendNotificationSync);
        safe->submit({Op::bpm, i, safe->rows[i].bpm.getValue()});
        safe->rows[i].wave->load(file);
        safe->rows[i].title.setText(
            juce::String(i + 1) + "   " + juce::String::fromUTF8(key.c_str()) +
                "   " + file.getFileNameWithoutExtension(),
            juce::dontSendNotification);
      });
    });
  }
  void timerCallback() override {
    // Acknowledging the latest load also acknowledges all older queued loads.
    controllers.drain();
    if (healthTick++ % 30 == 0) {
      auto *audio = deviceManager.getCurrentAudioDevice();
      auto info = juce::String("No audio output");
      if (audio && audio->getCurrentSampleRate() > 0) {
        auto rate = audio->getCurrentSampleRate();
        auto latency = audio->getOutputLatencyInSamples() * 1000. / rate;
        info = juce::String(rate / 1000., 1) + " kHz  /  " +
               juce::String(audio->getCurrentBufferSizeSamples()) +
               " frames  /  " + juce::String(latency, 1) + " ms out  /  " +
               juce::String(deviceManager.getXRunCount()) + " xruns  /  " +
               juce::String(misses.load()) + " late frames";
      }
      health.setText(info, juce::dontSendNotification);
    }
    bool caughtUp = true;
    for (int i = 0; i < 4; ++i) {
      auto &row = rows[i];
      row.peak = std::max(row.peak * .93, peaks[i].load() / 1000.);
      int mask = padMasks[i].load();
      for (int k = 0; k < 8; ++k) {
        auto &pad = row.cues[k];
        pad.setToggleState((mask & (1 << k)) != 0, juce::dontSendNotification);
        auto label = juce::String(k + 1);
        if (mask & (1 << (k + 8)))
          label += " Loop";
        if (pad.getButtonText() != label)
          pad.setButtonText(label);
      }
      int state = flags[i].load();
      for (auto *b : {&row.play, &row.back, &row.loop, &row.pfl, &row.quant}) {
        b->setToggleState((state & 1) != 0, juce::dontSendNotification);
        state >>= 1;
      }
      caughtUp &= active[i].load() == current[i].get();
      rows[i].wave->progress = positions[i].load() / 10000.;
      rows[i].wave->repaint();
      if (!rows[i].seek.isMouseButtonDown())
        rows[i].seek.setValue(positions[i].load() / 10000.,
                              juce::dontSendNotification);
    }
    // An edit holds its source until the last load acknowledgement above.
    drainPads();
    if (caughtUp)
      retired.clear();
    if (saveError.exchange(false))
      juce::AlertWindow::showMessageBoxAsync(
          juce::MessageBoxIconType::WarningIcon, "Could not save pads",
          "Check free space and library permissions.");
  }
};

// Native window and device lifetime follow the JUCE application lifecycle.
class App final : public juce::JUCEApplication {
  class Window final : public juce::DocumentWindow {
  public:
    Window()
        : DocumentWindow("Lenlu Workstation", juce::Colours::black,
                         allButtons) {
      setUsingNativeTitleBar(true);
      setContentOwned(new Console, true);
      setResizable(true, true);
      setResizeLimits(920, 840, 4096, 4096);
      centreWithSize(1100, 900);
      setVisible(true);
    }
    void closeButtonPressed() override {
      juce::JUCEApplication::getInstance()->systemRequestedQuit();
    }
  };
  std::unique_ptr<Window> window;

public:
  const juce::String getApplicationName() override {
    return "Lenlu Workstation";
  }
  const juce::String getApplicationVersion() override { return "0.1.0"; }
  void initialise(const juce::String &) override {
    window = std::make_unique<Window>();
  }
  void shutdown() override { window.reset(); }
};
START_JUCE_APPLICATION(App)
