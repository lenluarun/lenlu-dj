#pragma once
#include "Sampler.h"
#include <juce_audio_utils/juce_audio_utils.h>

// Message-thread owner of pad controls and decoded clips. The console drains
// the shared worker before destroying this component.
class SamplerPanel final : public juce::Component, private juce::Timer {
public:
  SamplerPanel(juce::AudioFormatManager &formats, juce::ThreadPool &pool)
      : manager(formats), workers(pool) {
    for (auto *c : {&bank, &mode})
      addAndMakeVisible(*c);
    for (int i = 1; i <= 8; ++i)
      bank.addItem("Bank " + juce::String(i), i);
    bank.setSelectedId(1, juce::dontSendNotification);
    bank.onChange = [this] { refresh(); };
    mode.addItemList({"One shot", "Loop", "Stutter", "Load pad", "Stop pad"},
                     1);
    mode.setSelectedId(1, juce::dontSendNotification);
    addAndMakeVisible(expand);
    expand.onClick = [this] {
      int id = bank.getNumItems() + 1;
      if (id > 16)
        return;
      bank.addItem("Bank " + juce::String(id), id);
      bank.setSelectedId(id);
      expand.setEnabled(id < 16);
    };
    addAndMakeVisible(stop);
    stop.onClick = [this] { dispatch({Sampler::stopAll, 0}); };
    for (size_t i = 0; i < buttons.size(); ++i) {
      addAndMakeVisible(buttons[i]);
      buttons[i].onClick = [this, i] {
        const auto slot = first() + i;
        auto id = mode.getSelectedId();
        if (id == 5) {
          dispatch({Sampler::stop, slot});
          return;
        }
        if (id == 4 || !clips[slot]) {
          choose(slot);
          return;
        }
        if (id != 1 && engine.playing(slot)) {
          dispatch({Sampler::stop, slot});
          return;
        }
        dispatch({id == 1   ? Sampler::once
                  : id == 2 ? Sampler::loop
                            : Sampler::stutter,
                  slot});
      };
    }
    refresh();
    startTimerHz(30);
  }
  void resized() override {
    auto area = getLocalBounds();
    bank.setBounds(area.removeFromLeft(95));
    expand.setBounds(area.removeFromLeft(35));
    mode.setBounds(area.removeFromLeft(110));
    stop.setBounds(area.removeFromRight(95));
    int w = area.getWidth() / 8;
    for (auto &b : buttons)
      b.setBounds(area.removeFromLeft(w).reduced(1));
  }
  Sampler engine;

private:
  juce::AudioFormatManager &manager;
  juce::ThreadPool &workers;
  juce::ComboBox bank, mode;
  juce::TextButton expand{"+"}, stop{"Stop pads"};
  std::array<juce::TextButton, 8> buttons;
  std::unique_ptr<juce::FileChooser> chooser;
  std::array<std::shared_ptr<Clip>, Sampler::slots> clips{};
  std::array<juce::String, Sampler::slots> names{};
  std::vector<std::shared_ptr<Clip>> retired;
  size_t first() const {
    return size_t(std::max(0, bank.getSelectedItemIndex())) * 8;
  }
  static void error(const juce::String &reason) {
    juce::AlertWindow::showMessageBoxAsync(
        juce::MessageBoxIconType::WarningIcon, "Sampler", reason);
  }
  bool dispatch(Sampler::Command command) {
    if (engine.send(command))
      return true;
    error("Sampler busy. Try again.");
    return false;
  }
  void refresh() {
    for (size_t i = 0; i < buttons.size(); ++i) {
      auto &name = names[first() + i];
      buttons[i].setButtonText(
          name.isEmpty() ? "Pad " + juce::String(int(i + 1)) : name);
    }
  }
  void timerCallback() override {
    for (size_t i = 0; i < buttons.size(); ++i)
      buttons[i].setToggleState(engine.playing(first() + i),
                                juce::dontSendNotification);
    if (retired.empty())
      return;
    for (size_t i = 0; i < clips.size(); ++i)
      if (!engine.released(i, clips[i].get()))
        return;
    retired.clear();
  }
  void choose(size_t slot) {
    chooser = std::make_unique<juce::FileChooser>("Load a short sample");
    chooser->launchAsync(
        juce::FileBrowserComponent::openMode |
            juce::FileBrowserComponent::canSelectFiles,
        [this, slot](const auto &fc) {
          auto file = fc.getResult();
          if (!file.existsAsFile())
            return;
          juce::Component::SafePointer<SamplerPanel> safe(this);
          workers.addJob([this, file, slot, safe] {
            auto clip = std::make_shared<Clip>();
            std::unique_ptr<juce::AudioFormatReader> reader(
                manager.createReaderFor(file));
            if (reader && reader->sampleRate > 0 &&
                reader->lengthInSamples > 0 &&
                reader->lengthInSamples <= reader->sampleRate * 10 &&
                reader->lengthInSamples <= 960000) {
              clip->rate = reader->sampleRate;
              for (auto &ch : clip->audio)
                ch.resize(size_t(reader->lengthInSamples));
              float *data[]{clip->audio[0].data(), clip->audio[1].data()};
              juce::AudioBuffer<float> buffer(data, 2, int(clip->size()));
              if (!reader->read(&buffer, 0, int(clip->size()), 0, true, true))
                clip.reset();
            } else
              clip.reset();
            juce::MessageManager::callAsync([safe, slot, clip, file] {
              if (!safe)
                return;
              if (!clip) {
                error("Choose a supported clip up to 10 seconds and 960,000 "
                      "frames.");
                return;
              }
              size_t total = clip->size();
              for (size_t i = 0; i < safe->clips.size(); ++i)
                if (i != slot && safe->clips[i])
                  total += safe->clips[i]->size();
              for (auto &old : safe->retired)
                total += old->size();
              if (total > 32 * 1024 * 1024) {
                error("Sample memory is full. Replace a long clip with a "
                      "shorter one.");
                return;
              }
              if (!safe->dispatch({Sampler::replace, slot, clip.get()}))
                return;
              if (safe->clips[slot])
                safe->retired.push_back(safe->clips[slot]);
              safe->clips[slot] = clip;
              safe->names[slot] = file.getFileNameWithoutExtension();
              safe->refresh();
            });
          });
        });
  }
};
