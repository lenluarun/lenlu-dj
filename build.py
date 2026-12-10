from pathlib import Path
import platform
import subprocess
import sys

base = Path(__file__).resolve().parent
args = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--windowed", "--name", "Lenlu DJ",
        "--add-data", "ui:ui", "--add-data", "packaging/upgrade.ps1:packaging",
        "--add-data", "packaging/upgrade.sh:packaging"]
if platform.system() == "Windows":
    args += ["--onefile", "--icon", "ui/icon.ico"]
elif platform.system() == "Darwin":
    args += ["--onedir", "--icon", "ui/icon.png", "--osx-bundle-identifier", "com.lenlugroups.lenludj"]
subprocess.run(args + ["app.py"], cwd=base, check=True)
