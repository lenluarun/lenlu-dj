"""Build one desktop installer from the current checkout on its native runner."""
import hashlib
import json
import os
import platform
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
desktop = ROOT / "desktop"
runtime = desktop / "runtime"
runtime.mkdir(exist_ok=True)
output = ROOT / "dist-release"
output.mkdir(exist_ok=True)
version = json.loads((desktop / "package.json").read_text())["version"]
if os.environ.get("RELEASE_TAG") not in (None, "", "v" + version):
    sys.exit("The tag must match the desktop version")
system = platform.system()
helper, digest = {
    "Darwin": ("yt-dlp_macos", "4cc85940e10e5d7f8705d1461dba87fda6d9f703fc3ea3de978349c4492c1417"),
    "Linux": ("yt-dlp_linux", "babeaad74de6d6457ea026b3934fff8de57e0d65a353d93895957af07c427046"),
    "Windows": ("yt-dlp.exe", "ac8abef21e2c2a6a341cff7969b05497aad40390b22beb5ab1bd1cdcf8792df5"),
}[system]
extension = ".exe" if system == "Windows" else ""
engine = "lenlu-dj" + extension
def run(*args, cwd=ROOT):
    subprocess.run(list(map(str, args)), cwd=cwd, check=True)

def compile_engine(target=None):
    args = ["cargo", "build", "--locked", "--release", "--manifest-path", "src-rust/Cargo.toml"]
    if target:
        args += ["--target", target]
    run(*args)
    return ROOT / "src-rust" / "target" / (target or "") / "release" / engine

if system == "Darwin":
    targets = ["aarch64-apple-darwin", "x86_64-apple-darwin"]
    run("rustup", "target", "add", *targets)
    run("lipo", "-create", *(compile_engine(t) for t in targets), "-output", runtime / engine)
else:
    shutil.copy2(compile_engine(), runtime / engine)
run(runtime / engine, "--dsp-selftest")
shutil.copytree(ROOT / "ui", runtime / "ui", dirs_exist_ok=True)
helper_path = runtime / ("yt-dlp" + extension)
if not helper_path.exists() or hashlib.file_digest(helper_path.open("rb"), "sha256").hexdigest() != digest:
    urllib.request.urlretrieve("https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.06/" + helper, helper_path)
with helper_path.open("rb") as f:
    if hashlib.file_digest(f, "sha256").hexdigest() != digest:
        sys.exit("Bundled search helper failed checksum verification")
helper_path.chmod(0o755)
run(helper_path, "--version")
shutil.copy2(ROOT / "packaging" / "THIRD-PARTY.txt", runtime)
builder = desktop / "node_modules" / "electron-builder" / "cli.js"
base = ["node", builder, "--publish", "never"]
dist = desktop / "dist"
if system == "Linux":
    run(*base, "--linux", "--dir", "--x64", cwd=desktop)
    installer = output / f"Lenlu-DJ-{version}-Linux-x64.run"
    with installer.open("wb") as f:
        f.write((ROOT / "packaging/linux-installer.sh").read_bytes())
        with tarfile.open(fileobj=f, mode="w|gz", compresslevel=5) as tar:
            tar.add(dist / "linux-unpacked", arcname=".")
    installer.chmod(0o755)
else:
    target, arch, suffix = ("mac", "universal", "pkg") if system == "Darwin" else ("win", "x64", "exe")
    run(*base, "--"+target, "--"+arch, cwd=desktop)
    files = list(dist.glob("*."+suffix))
    if len(files) != 1:
        sys.exit(f"Expected exactly one {suffix} installer, found {len(files)}")
    shutil.copy2(files[0], output / f"Lenlu-DJ-{version}-{'macOS' if system == 'Darwin' else 'Windows'}-{arch}.{suffix}")
