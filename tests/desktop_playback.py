"""Optional desktop integration test. Requires an interactive WebView2/WebKit session."""
import sys
import time
import traceback
from pathlib import Path

import webview
if sys.platform == "darwin":
    import objc
    objc.options.verbose = True
from test_playback import ManualDevice, RecordingFiles

# Isolate the test origin from any installed copy already serving its UI.
webview.settings["DEFAULT_HTTP_PORT"] = 0

root = Path(__file__).resolve().parents[1]
backend = ManualDevice()
api = RecordingFiles(backend)
window = webview.create_window("Lenlu playback verification", str(root / "ui/index.html"),
                               js_api=api, hidden=sys.platform != "darwin")
errors = []


def wait(expression):
    deadline = time.monotonic()+30
    while time.monotonic()<deadline:
        if window.evaluate_js(expression):
            return
        time.sleep(.05)
    raise AssertionError(f"Timed out waiting for {expression}: " + str(window.evaluate_js(
        "[$('notice').textContent,$('routeInfo').textContent]")))


def verify():
    try:
        if not window.events.loaded.wait(90):
            raise AssertionError(f"Desktop page failed to load at {window.real_url}, "
                                 f"shown={window.events.shown.is_set()}, "
                                 f"before_load={window.events.before_load.is_set()}")
        wait("document.getElementById('audioOpen') && !$('audioOpen').hidden")
        window.run_js("$('audioOpen').click()")
        wait("$('audioSettings').open")
        window.run_js("$('applyAudio').click()")
        wait("nativeAudio.online && !nativeAudio.pending && !$('audioSettings').open")
        # Real local-file import/decode handler, library Load buttons and channel controls.
        window.run_js("""
          const transfer=new DataTransfer();
          for(const [name,l,r] of [["Test A",4096,-8192],["Test B",24576,16384]]) {
            const n=4096, wav=new ArrayBuffer(44+n*4), v=new DataView(wav);
            for(const [offset,str] of [[0,"RIFF"],[8,"WAVEfmt "],[36,"data"]])
              [...str].forEach((c,i)=>v.setUint8(offset+i,c.charCodeAt(0)));
            for(const [offset,value] of [[4,36+n*4],[16,16],[24,ctx.sampleRate],[28,4*ctx.sampleRate],[40,n*4]])
              v.setUint32(offset,value,true);
            for(const [offset,value] of [[20,1],[22,2],[32,4],[34,16]])v.setUint16(offset,value,true);
            for(let i=0;i<n;i++){v.setInt16(44+4*i,l,true);v.setInt16(46+4*i,r,true);}
            transfer.items.add(new File([wav],name+".wav",{type:"audio/wav"}));
          }
          $("files").files=transfer.files;$("files").dispatchEvent(new Event("change"));
        """)
        wait("library.some(t=>t.name==='Test B.wav')")
        window.run_js("""
          const rows=[...$("tracks").children];
          rows.find(row=>row.querySelector("strong").textContent==="Test A.wav").querySelectorAll(".loads button")[0].click();
          rows.find(row=>row.querySelector("strong").textContent==="Test B.wav").querySelectorAll(".loads button")[1].click();
          const change=(input,value)=>{input.value=value;input.dispatchEvent(new Event("input"));};
          change($("master"),1);change($("xf"),-1);
          change([...widgets[1].channel.querySelectorAll("label")].find(el=>el.textContent==="Level").querySelector("input"),0);
          decks[1].el.querySelector("[data-pfl]").click();
          decks.slice(0,2).forEach(d=>d.el.querySelector("[data-play]").click());
        """)
        wait("!nativeAudio.pending")
        # The platform decoder controls PCM16 normalization. Compare to its
        # actual stereo samples before upload, including the sign of each side.
        samples = window.evaluate_js("decks.slice(0,2).flatMap(d=>[0,1].map(ch=>d.track.buffer.getChannelData(ch)[0]))")
        assert samples[0] > 0 > samples[1] and samples[2] > samples[0] and samples[3] > 0
        assert backend.stream.render(32) == samples*32
        window.run_js('decks[1].el.querySelector("[data-pfl]").click()')
        wait("!nativeAudio.pending")
        assert backend.stream.render(32) == (samples[:2]+[0,0])*32
        wait("decks[0].pos()===Math.floor(64*decks[0].track.buffer.sampleRate/48000)/decks[0].track.buffer.sampleRate")
        window.run_js("$('audioOpen').click()")
        wait("$('audioSettings').open")
        window.run_js("$('webAudio').click()")
        wait("!nativeAudio.enabled && !$('audioSettings').open")
        assert not backend.stream.active
        print("Desktop import, load, level, transport, clock and independent cue passed.")
    except Exception:
        errors.append(traceback.format_exc())
    finally:
        window.destroy()


if __name__ == "__main__":
    webview.start(verify, private_mode=False)
    api._shutdown()
    if errors:
        sys.exit(errors[0])
