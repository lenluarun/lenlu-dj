#pragma once
#include <array>
#include <atomic>
#include <juce_opengl/juce_opengl.h>

// A detached stage receives meter snapshots only. Painting never touches audio
// buffers.
class Stage final : public juce::DocumentWindow {
  class View final : public juce::Component, private juce::Timer {
  public:
    explicit View(const std::array<std::atomic<int>, 4> &source)
        : levels(source) {
      setSize(800, 450);
      context.attachTo(*this);
      startTimerHz(60);
    }
    ~View() override {
      stopTimer();
      context.detach();
    }
    void paint(juce::Graphics &g) override {
      g.fillAll(juce::Colour(0xff08101a));
      const auto bounds = getLocalBounds().toFloat();
      const auto center = bounds.getCentre();
      const float scale =
          std::min(bounds.getWidth(), bounds.getHeight()) * .38f;
      for (size_t i = 0; i < levels.size(); ++i) {
        const float peak = float(levels[i].load()) / 1000.f;
        const float radius = scale * (.2f + float(i) * .21f + .14f * peak);
        g.setColour(juce::Colour::fromHSV(float(i) * .18f + .08f, .65f,
                                          .28f + .7f * std::min(1.f, peak),
                                          1.f));
        g.drawEllipse(center.x - radius, center.y - radius, radius * 2,
                      radius * 2, 2.f + 9.f * peak);
      }
    }

  private:
    void timerCallback() override { repaint(); }
    const std::array<std::atomic<int>, 4> &levels;
    juce::OpenGLContext context;
  };

public:
  explicit Stage(const std::array<std::atomic<int>, 4> &levels)
      : DocumentWindow("Lenlu Stage", juce::Colours::black, allButtons) {
    setUsingNativeTitleBar(true);
    setResizable(true, true);
    setContentOwned(new View(levels), true);
    centreWithSize(800, 450);
  }
  void closeButtonPressed() override { setVisible(false); }
};
