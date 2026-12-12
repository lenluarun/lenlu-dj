#pragma once
#include "Engine.h"
#include <juce_audio_devices/juce_audio_devices.h>
#include <juce_osc/juce_osc.h>

// MIDI callbacks enqueue raw controller changes. Mapping and actions run on the
// message thread.
class Controllers final : private juce::MidiInputCallback,
                          private juce::OSCReceiver::Listener<
                              juce::OSCReceiver::MessageLoopCallback> {
public:
  struct Event {
    int key{}, value{};
  };
  struct Binding {
    int deck{}, action{};
  };
  Controllers() { receiver.addListener(this); }
  ~Controllers() override {
    if (input)
      input->stop();
    receiver.removeListener(this);
    receiver.disconnect();
  }
  bool select(const juce::String &device) {
    if (input)
      input->stop();
    input = juce::MidiInput::openDevice(device, this);
    if (input)
      input->start();
    return input != nullptr;
  }
  bool listen(bool on) {
    receiver.disconnect();
    return !on || receiver.connect(9500);
  }
  void learn(Binding b) {
    target = b;
    learning = true;
  }
  void drain() {
    Event e;
    while (events.pop(e)) {
      if (learning) {
        bindings[e.key] = target;
        learning = false;
        if (onLearn)
          onLearn();
      }
      auto it = bindings.find(e.key);
      if (it != bindings.end() && onControl)
        onControl(it->second, e.value / 127.);
    }
  }
  juce::var save() const {
    juce::Array<juce::var> list;
    for (auto [key, b] : bindings) {
      juce::Array<juce::var> row;
      row.add(key);
      row.add(b.deck);
      row.add(b.action);
      list.add(row);
    }
    return list;
  }
  void restore(const juce::var &value) {
    if (auto list = value.getArray()) {
      bindings.clear();
      for (auto &entry : *list) {
        if (auto row = entry.getArray(); row && row->size() == 3) {
          int k = int((*row)[0]), d = int((*row)[1]), a = int((*row)[2]);
          if (k >= 0 && k < 4096 && d >= 0 && d < 4 && a >= 0 && a < 3)
            bindings[k] = {d, a};
        }
      }
    }
  }
  std::function<void(Binding, double)> onControl;
  std::function<void()> onLearn;

private:
  void handleIncomingMidiMessage(juce::MidiInput *,
                                 const juce::MidiMessage &msg) override {
    int channel = (msg.getChannel() - 1) * 256;
    if (msg.isController())
      events.push(
          {channel + msg.getControllerNumber(), msg.getControllerValue()});
    else if (msg.isNoteOn())
      events.push({channel + 128 + msg.getNoteNumber(), msg.getVelocity()});
  }
  void oscMessageReceived(const juce::OSCMessage &message) override {
    auto parts = juce::StringArray::fromTokens(
        message.getAddressPattern().toString(), "/", "");
    parts.removeEmptyStrings();
    if (parts.size() != 3 || parts[0] != "deck" || message.size() != 1 ||
        !message[0].isFloat32())
      return;
    const int deck = parts[1].getIntValue() - 1;
    const int action =
        juce::StringArray{"level", "pitch", "play"}.indexOf(parts[2]);
    const auto value = message[0].getFloat32();
    if (action >= 0 && deck >= 0 && deck < 4 && std::isfinite(value) &&
        onControl)
      onControl({deck, action}, std::clamp(double(value), 0., 1.));
  }
  Mailbox<Event, 256> events;
  std::map<int, Binding> bindings;
  Binding target;
  bool learning = false;
  std::unique_ptr<juce::MidiInput> input;
  juce::OSCReceiver receiver;
};
