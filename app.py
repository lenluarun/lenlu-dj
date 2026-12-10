import base64
import sys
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
    icon = page.with_name("icon.ico" if sys.platform == "win32" else "icon.png")
    if sys.platform == "win32":
        from ctypes import windll
        windll.shell32.SetCurrentProcessExplicitAppUserModelID("com.lenlugroups.lenludj")
    api = RecordingFiles()
    webview.create_window("Lenlu DJ · Lenlu Groups", str(page), js_api=api,
                          width=1440, height=940, min_size=(900, 650), background_color="#10141c")
    updater = ReleaseUpdater()
    threading.Thread(target=updater.check, daemon=True).start()
    try:
        webview.start(private_mode=False, icon=str(icon))
    finally:
        api._shutdown()
    updater.apply_on_exit()
