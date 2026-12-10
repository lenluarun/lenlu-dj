"""Fetch stable Lenlu DJ releases and apply a verified update after normal exit."""
import hashlib
import json
import logging
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from urllib.request import Request, urlopen

VERSION = "1.1.0"
REPOSITORY = "lenluarun/lenlu-dj"


def version_tuple(tag):
    match = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)", tag)
    return tuple(map(int, match.groups())) if match else ()


def download_update(folder, executable):
    api = f"https://api.github.com/repos/{REPOSITORY}/releases/latest"
    with urlopen(Request(api, headers={"User-Agent": "Lenlu-DJ/" + VERSION}), timeout=15) as response:
        release = json.load(response)
    tag = release["tag_name"]
    if release["draft"] or release["prerelease"] or version_tuple(tag) <= version_tuple(VERSION):
        return None
    if sys.platform == "win32":
        target = executable
        asset = "Lenlu-DJ-Windows-x64.exe"
    elif sys.platform == "darwin":
        target = executable.parents[2]
        if target.suffix != ".app":
            return None
        arch = {"arm64": "Apple-Silicon", "x86_64": "Intel"}[platform.machine()]
        writable = os.access(target.parent, os.W_OK) and os.access(target, os.W_OK)
        if "/AppTranslocation/" in str(target):
            writable = False
        asset = f"Lenlu-DJ-macOS-{arch}" + (".app.zip" if writable else ".pkg")
    else:
        return None
    meta = next((a for a in release["assets"] if a["name"] == asset), None)
    if not meta or not re.fullmatch(r"sha256:[0-9a-f]{64}", meta.get("digest") or ""):
        raise ValueError("Missing update asset or SHA-256")
    url = f"https://github.com/{REPOSITORY}/releases/download/{tag}/{asset}"
    path = folder / asset
    digest = hashlib.sha256()
    with urlopen(url, timeout=45) as response, path.open("xb") as file:
        while chunk := response.read(1024 * 1024):
            file.write(chunk)
            digest.update(chunk)
    if path.stat().st_size != meta["size"] or meta["digest"] != "sha256:" + digest.hexdigest():
        raise ValueError("Update integrity check failed")
    return path, target


class ReleaseUpdater:
    def __init__(self):
        self.pending = None
        self.lock = threading.Lock()
        self.closing = False

    def check(self):
        if not getattr(sys, "frozen", False):
            return
        folder = Path(tempfile.mkdtemp(prefix="lenlu-update-"))
        try:
            update = download_update(folder, Path(sys.executable))
            with self.lock:
                if update and not self.closing:
                    self.pending = update
                    return
        except Exception:
            logging.warning("Update check failed", exc_info=True)
        shutil.rmtree(folder, ignore_errors=True)

    def apply_on_exit(self):
        with self.lock:
            self.closing = True
            update = self.pending
        if not update:
            return
        path, target = update
        if path.suffix == ".pkg":
            subprocess.Popen(["/usr/bin/open", str(path)])
            return
        source = Path(__file__).resolve().parent / "packaging"
        script = path.parent / ("upgrade.ps1" if sys.platform == "win32" else "upgrade.sh")
        shutil.copyfile(source / script.name, script)
        if sys.platform == "win32":
            shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
            subprocess.Popen([str(shell), "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                              "-File", str(script), str(os.getpid()), str(path), str(target)],
                             creationflags=subprocess.CREATE_NO_WINDOW)
        else:
            subprocess.Popen(["/bin/bash", str(script), str(os.getpid()), str(path), str(target)],
                             start_new_session=True)
