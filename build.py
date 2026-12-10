from pathlib import Path
import os
import platform
import shutil
import subprocess
import sys

base = Path(__file__).resolve().parent
output = base / "build" / "native"
output.mkdir(parents=True, exist_ok=True)
source = base / "native" / "mixer.cpp"
if platform.system() == "Windows":
    binary = output / "mixer.dll"
    if shutil.which("cl"):
        command = ["cl", "/nologo", "/std:c++17", "/O2", "/MT", "/LD", str(source),
                   "/link", "/OUT:" + str(binary)]
    else:
        zig = shutil.which("zig") or base / "build/toolchain/ziglang/zig.exe"
        command = [zig, "c++", "-std=c++17", "-O2", "-shared", source, "-o", binary]
        os.environ.setdefault("ZIG_GLOBAL_CACHE_DIR", str(base / "build/zig-cache"))
elif platform.system() == "Darwin":
    binary = output / "libmixer.dylib"
    command = ["clang++", "-std=c++17", "-O2", "-dynamiclib", source, "-o", binary]
else:
    raise SystemExit("Build on Windows or macOS.")
subprocess.run(command, cwd=output, check=True)
for test in (["tests/test_mixer.py", str(binary)], ["tests/test_schema.py"], ["tests/test_playback.py"]):
    subprocess.run([sys.executable, *test, "-v"], cwd=base, check=True)

args = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--windowed", "--name", "Lenlu DJ",
        "--add-binary", f"{binary}:native", "--add-data", "library/001_core.sql:library",
        "--add-data", "ui:ui", "--add-data", "packaging/upgrade.ps1:packaging",
        "--add-data", "packaging/upgrade.sh:packaging"]
if platform.system() == "Windows":
    args += ["--onefile", "--icon", "ui/icon.ico"]
else:
    args += ["--onedir", "--icon", "ui/icon.png", "--osx-bundle-identifier", "com.lenlugroups.lenludj"]
subprocess.run(args + ["app.py"], cwd=base, check=True)
