#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_opengl/juce_opengl.h>
#include "Engine.h"
#include <vector>

// Each source has a bounded stereo cache and a decoder thread that owns its reader.
class Source final : private juce::Thread {
public:
    explicit Source(std::unique_ptr<juce::AudioFormatReader> reader)
        : Thread("Track read-ahead"), format(std::move(reader)), rate(format->sampleRate), length(format->lengthInSamples) { startThread(); }
    ~Source() override { signalThreadShouldExit(); notify(); waitForThreadToExit(-1); }
    StreamCache cache;
private:
    std::unique_ptr<juce::AudioFormatReader> format;
public:
    const double rate;
    const int64_t length;
private:
    void run() override {
        while (!threadShouldExit()) {
            cache.fill([this](int64_t start, StreamCache::Page& p) {
                float* channels[]{p[0].data(),p[1].data()};
                juce::AudioBuffer<float> buffer(channels,2,StreamCache::frames);
                buffer.clear();
                if(start<length) format->read(&buffer,0,StreamCache::frames,start,true,true);
            });
            wait(3);
        }
    }
};

enum class Op { load, play, seek, pitch, level, reverse, cue, loop, bpm, downbeat, quantize, sync, jump, pfl, cross };
struct Change { Op op{}; int deck{}; double value{}; Source* source{}; };
struct Voice {
    Source* source{}; double frame{},pitch{1},level{0.8},direction{1},begin{},end{};
    BeatGrid grid; std::array<double,8> cues{{-1,-1,-1,-1,-1,-1,-1,-1}};
    bool playing{},quantized{true},pfl{};
};

// The callback alone mutates voices. The message thread owns every source lifetime.
class Console final : public juce::AudioAppComponent, private juce::Timer {
public:
    Console() {
        formats.registerBasicFormats();
        for(int i=0;i<4;++i){
            auto& row=rows[i];
            row.title.setText("Deck "+juce::String(i+1),juce::dontSendNotification);
            show(row.title);show(row.load);show(row.play);show(row.back);show(row.loop);show(row.sync);show(row.pfl);show(row.grid);show(row.quant);show(row.jump);show(row.bpm);
            row.load.onClick=[this,i]{ open(i); };
            bind(row.play,i,Op::play);bind(row.back,i,Op::reverse);bind(row.loop,i,Op::loop,4);
            bind(row.sync,i,Op::sync);bind(row.pfl,i,Op::pfl);bind(row.grid,i,Op::downbeat);
            bind(row.quant,i,Op::quantize);bind(row.jump,i,Op::jump,4);
            slider(row.pitch,-50,50,0,[this,i](double v){submit({Op::pitch,i,1+v/100});});
            slider(row.level,0,1,.8,[this,i](double v){submit({Op::level,i,v});});
            slider(row.seek,0,1,0,[this,i](double v){submit({Op::seek,i,v});});
            slider(row.bpm,40,260,120,[this,i](double v){submit({Op::bpm,i,v});});
            row.pitch.setName("Pitch percent");row.level.setName("Channel level");row.seek.setName("Track position");row.bpm.setName("Grid BPM");
            for(int k=0;k<8;++k){auto& pad=row.cues[k];pad.setButtonText(juce::String(k+1));show(pad);bind(pad,i,Op::cue,k);}
        }
        slider(cross,0,1,.5,[this](double v){submit({Op::cross,0,v});});cross.setName("Crossfader");
        show(device);device.onClick=[this]{
            juce::DialogWindow::LaunchOptions box;
            box.content.setOwned(new juce::AudioDeviceSelectorComponent(deviceManager,0,0,2,4,true,true,true,false));
            box.content->setSize(560,420);box.dialogTitle="Audio outputs";box.dialogBackgroundColour=juce::Colours::darkgrey;box.launchAsync();
        };
        setSize(1100,650); setAudioChannels(0,2);startTimerHz(20);
    }
    ~Console() override {stopTimer();shutdownAudio();workers.removeAllJobs(true,-1);}
    void prepareToPlay(int,double sr) override {sampleRate=sr;}
    void releaseResources() override {}
    void getNextAudioBlock(const juce::AudioSourceChannelInfo& info) override {
        Change c;while(commands.pop(c)) apply(c);
        info.clearActiveBufferRegion();
        for(int i=0;i<4;++i){
            auto& v=voices[i];auto* src=v.source;if(!src)continue;
            src->cache.wanted.store(static_cast<int64_t>(v.frame));
            const double angle=crossValue*1.5707963267948966;
            const auto gain=static_cast<float>(v.level*(i%2?std::sin(angle):std::cos(angle)));
            for(int n=0;n<info.numSamples && v.playing;++n){
                float l=0,r=0,l2=0,r2=0;auto at=static_cast<int64_t>(v.frame);
                auto next=std::min(at+1,src->length-1);
                if(v.end>v.begin && next>=v.end)next=static_cast<int64_t>(v.begin);
                if(!src->cache.sample(at,l,r)||!src->cache.sample(next,l2,r2)){misses.fetch_add(1);continue;}
                auto fraction=static_cast<float>(v.frame-at);l+=(l2-l)*fraction;r+=(r2-r)*fraction;
                const auto pos=info.startSample+n;
                for(int ch=0;ch<std::min(2,info.buffer->getNumChannels());++ch)
                    info.buffer->addSample(ch,pos,(ch==0?l:r)*gain);
                if(v.pfl && info.buffer->getNumChannels()>=4){info.buffer->addSample(2,pos,l);info.buffer->addSample(3,pos,r);}
                v.frame+=v.direction*v.pitch*src->rate/sampleRate;
                if(v.end>v.begin && (v.frame<v.begin || v.frame>=v.end)){
                    auto span=v.end-v.begin;v.frame=v.begin+std::fmod(std::fmod(v.frame-v.begin,span)+span,span);
                }else if(v.frame<0 || v.frame>=src->length){v.frame=0;v.playing=false;}
            }
            positions[i].store(static_cast<int>(10000*v.frame/src->length));
        }
        for(int ch=0;ch<info.buffer->getNumChannels();++ch){
            auto* samples=info.buffer->getWritePointer(ch,info.startSample);
            for(int n=0;n<info.numSamples;++n)samples[n]=std::clamp(samples[n],-1.f,1.f);
        }
    }
    void resized() override {
        auto area=getLocalBounds().reduced(8);auto footer=area.removeFromBottom(38);device.setBounds(footer.removeFromRight(120));cross.setBounds(footer);
        const int h=area.getHeight()/4;
        for(auto& r:rows){auto strip=area.removeFromTop(h).reduced(3);r.title.setBounds(strip.removeFromTop(22));
            auto controls=strip.removeFromTop(28);
            for(auto* btn:{&r.load,&r.play,&r.back,&r.loop,&r.sync,&r.pfl,&r.grid,&r.quant,&r.jump})btn->setBounds(controls.removeFromLeft(std::max(48,getWidth()/10)).reduced(1));
            auto sliders=strip.removeFromTop(30);int width=sliders.getWidth()/4;
            for(auto* s:{&r.seek,&r.pitch,&r.level,&r.bpm})s->setBounds(sliders.removeFromLeft(width));
            auto pads=strip.removeFromTop(24);int w=pads.getWidth()/8;for(auto& pad:r.cues)pad.setBounds(pads.removeFromLeft(w).reduced(1));}
    }
private:
    struct Row { juce::Label title;juce::TextButton load{"Load"},play{"Play / pause"},back{"Reverse"},loop{"Loop 4"},sync{"Sync"},pfl{"Cue bus"},grid{"Downbeat"},quant{"Quantize"},jump{"Jump +4"};std::array<juce::TextButton,8> cues;juce::Slider seek,pitch,level,bpm; };
    std::array<Row,4> rows;
    std::array<Voice,4> voices{};
    std::array<std::atomic<int>,4> positions{};
    std::array<std::atomic<Source*>,4> active{};
    std::array<std::shared_ptr<Source>,4> current{};
    std::vector<std::shared_ptr<Source>> retired;
    Mailbox<Change,256> commands;
    juce::AudioFormatManager formats;juce::ThreadPool workers{1};
    juce::Slider cross;juce::TextButton device{"Audio outputs"};std::unique_ptr<juce::FileChooser> chooser;
    std::atomic<unsigned> misses{0};double sampleRate{48000},crossValue{.5};
    void show(juce::Component& c){addAndMakeVisible(c);}
    bool submit(Change c){if(commands.push(c))return true;juce::AlertWindow::showMessageBoxAsync(juce::MessageBoxIconType::WarningIcon,"Control busy","Try the control again.");return false;}
    void bind(juce::TextButton& b,int i,Op op,double value=0){b.onClick=[this,i,op,value]{submit({op,i,value});};}
    template<class F> void slider(juce::Slider& s,double lo,double hi,double initial,F callback){
        show(s);s.setRange(lo,hi);s.setValue(initial);s.setTextBoxStyle(juce::Slider::TextBoxRight,false,54,22);
        s.onValueChange=[&s,callback]{callback(s.getValue());};
    }
    void apply(Change c) noexcept {
        auto& v=voices[c.deck];
        if(c.op==Op::load){v=Voice{};v.source=c.source;v.grid.rate=c.source->rate;active[c.deck].store(c.source);return;}
        if(c.op==Op::cross){crossValue=c.value;return;}
        if(c.op==Op::level){v.level=c.value;return;}if(c.op==Op::pitch){v.pitch=c.value;return;}
        if(!v.source)return;
        const double last=double(v.source->length-1);
        const double point=std::clamp(v.quantized?v.grid.snap(v.frame):v.frame,0.,last);
        switch(c.op){
        case Op::play:v.playing=!v.playing;break;
        case Op::reverse:v.direction=-v.direction;break;
        case Op::seek:v.frame=c.value*last;v.end=0;break;
        case Op::jump:v.frame=std::clamp(v.frame+c.value*v.grid.beat(),0.,last);v.end=0;break;
        case Op::quantize:v.quantized=!v.quantized;break;
        case Op::bpm:v.grid.bpm=c.value;break;
        case Op::downbeat:v.grid.origin=v.frame;break;
        case Op::pfl:v.pfl=!v.pfl;break;
        case Op::cue:{auto& cue=v.cues[static_cast<size_t>(c.value)];if(cue<0)cue=point;else {v.frame=cue;v.end=0;}break;}
        case Op::loop:if(v.end>v.begin)v.end=0;else {v.begin=point;v.frame=point;v.end=std::min(last+1,point+c.value*v.grid.beat());}break;
        case Op::sync:for(auto& other:voices)if(&other!=&v && other.playing){
            v.pitch=other.grid.bpm*other.pitch/v.grid.bpm;
            const double beats=(other.frame-other.grid.origin)/other.grid.beat();
            v.frame=std::clamp(v.grid.snap(v.frame)+(beats-std::round(beats))*v.grid.beat(),0.,last);v.end=0;break;}break;
        default:break;}
    }
    void open(int i){
        chooser=std::make_unique<juce::FileChooser>("Load a track");
        chooser->launchAsync(juce::FileBrowserComponent::openMode|juce::FileBrowserComponent::canSelectFiles,[this,i](const auto& fc){
            auto file=fc.getResult();if(!file.existsAsFile())return;
            juce::Component::SafePointer<Console> safe(this);
            workers.addJob([this,file,i,safe]{
                std::unique_ptr<juce::AudioFormatReader> reader(formats.createReaderFor(file));
                auto src=reader && reader->lengthInSamples>0 ? std::make_shared<Source>(std::move(reader)):nullptr;
                juce::MessageManager::callAsync([safe,i,src,name=file.getFileNameWithoutExtension()]{
                    if(!safe)return;
                    if(!src){juce::AlertWindow::showMessageBoxAsync(juce::MessageBoxIconType::WarningIcon,"Track unavailable","Select a supported audio file.");return;}
                    if(!safe->submit({Op::load,i,0,src.get()}))return;
                    if(safe->current[i])safe->retired.push_back(safe->current[i]);
                    safe->current[i]=src;safe->rows[i].title.setText(name,juce::dontSendNotification);
                });
            });
        });
    }
    void timerCallback() override {
        // Acknowledging the latest load also acknowledges all older queued loads.
        bool caughtUp=true;
        for(int i=0;i<4;++i){caughtUp &= active[i].load()==current[i].get();
            if(!rows[i].seek.isMouseButtonDown())rows[i].seek.setValue(positions[i].load()/10000.,juce::dontSendNotification);}
        if(caughtUp)retired.clear();
    }
};

// Native window and device lifetime follow the JUCE application lifecycle.
class App final : public juce::JUCEApplication {
    class Window final : public juce::DocumentWindow {
    public:
        Window():DocumentWindow("Lenlu Workstation",juce::Colours::black,allButtons){setUsingNativeTitleBar(true);setContentOwned(new Console,true);setResizable(true,true);setResizeLimits(720,540,4096,4096);centreWithSize(1100,650);setVisible(true);}
        void closeButtonPressed() override {juce::JUCEApplication::getInstance()->systemRequestedQuit();}
    };
    std::unique_ptr<Window> window;
public:
    const juce::String getApplicationName() override{return "Lenlu Workstation";}
    const juce::String getApplicationVersion() override{return "0.1.0";}
    void initialise(const juce::String&) override{window=std::make_unique<Window>();}
    void shutdown() override{window.reset();}
};
START_JUCE_APPLICATION(App)
