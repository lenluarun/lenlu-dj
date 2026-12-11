"""Install the generated package and check the installed renderer, native engine and font."""
import os
from pathlib import Path
import platform
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
installer, = (root / "dist-release").iterdir()
with tempfile.TemporaryDirectory() as temp:
    profile = Path(temp) / "profile"
    if platform.system() == "Windows":
        dest = Path(temp) / "installed"
        subprocess.run([str(installer), "/S", "/D="+str(dest)], check=True, timeout=180)
        app = dest / "Lenlu DJ.exe"
    elif platform.system() == "Darwin":
        subprocess.run(["sudo", "installer", "-pkg", installer, "-target", "/"], check=True)
        app = Path("/Applications/Lenlu DJ.app/Contents/MacOS/Lenlu DJ")
        subprocess.run(["lipo", app, "-verify_arch", "arm64", "x86_64"], check=True)
    else:
        subprocess.run(["sudo", "sh", installer], check=True)
        app = Path("/usr/local/bin/lenlu-dj")
    command = [str(app), "--verify-install", "--user-data-dir="+str(profile)]
    if platform.system() == "Linux":
        command = ["xvfb-run", "-a"] + command
    subprocess.run(command, check=True, timeout=120, env={**os.environ, "LENLU_SMOKE": "1"})
    if not (profile / "verified").is_file():
        raise RuntimeError("Installed desktop did not complete the renderer checks")
