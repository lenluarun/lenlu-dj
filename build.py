from pathlib import Path
import platform
import subprocess
import sys

base = Path(__file__).resolve().parent
args = [sys.executable, "-m", "PyInstaller", "--onefile", "--windowed", "--name", "Lenlu DJ",
        "--add-data", "ui:ui"]
if platform.system() == "Windows":
    args += ["--icon", "ui/icon.ico"]
elif platform.system() == "Darwin":
    args += ["--icon", "ui/icon.png", "--osx-bundle-identifier", "com.lenlugroups.lenludj"]
subprocess.run(args + ["app.py"], cwd=base, check=True)
