import base64
from pathlib import Path

import threading

import webview
from updater import ReleaseUpdater


from playback import Playback


class RecordingFiles(Playback):
    def save_recording(self, audio, extension):
        if extension not in {"mp4", "webm"}:
            raise ValueError("Unsupported recording format")
        location = webview.windows[0].create_file_dialog(
            webview.FileDialog.SAVE, save_filename=f"Lenlu Mix.{extension}"
        )
        if not location:
            return "Save cancelled."
        target = Path(location if isinstance(location, str) else location[0])
        target.write_bytes(base64.b64decode(audio, validate=True))
        return f"Recording saved to {target.name}"


if __name__ == "__main__":
    page = Path(__file__).resolve().parent / "ui" / "index.html"
    api = RecordingFiles()
    webview.create_window("Lenlu DJ · Lenlu Groups", str(page), js_api=api,
                          width=1440, height=940, min_size=(900, 650), background_color="#10141c")
    updater = ReleaseUpdater()
    threading.Thread(target=updater.check, daemon=True).start()
    try:
        webview.start(private_mode=False)
    finally:
        api._shutdown()
    updater.apply_on_exit()
