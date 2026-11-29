#!/usr/bin/env bash
# Run the shipped renderer with no source dictionaries mounted.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
binary=$(realpath "${1:-$root/target/release/chimera}")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
run() { bwrap --ro-bind / / --proc /proc --dev /dev --tmpfs "$root/public/data" --bind "$tmp" "$tmp" --chdir "$tmp" -- "$binary" "$@"; }
run syllables 'Hello 世界' > "$tmp/syllables.json"
run render text "$tmp/sample" 'Hello, voice system.'
python3 - "$tmp" <<'PY'
import json, sys, wave
from pathlib import Path
p = Path(sys.argv[1])
assert len(json.loads((p / "syllables.json").read_text())) >= 3
with wave.open(str(p / "sample.wav"), "rb") as w:
    assert (w.getframerate(), w.getnchannels(), w.getsampwidth()) == (48000, 1, 2)
    assert w.getnframes() > 0 and any(w.readframes(w.getnframes()))
    print(f"source-free native smoke: 48 kHz mono PCM16, {w.getnframes()} frames")
PY
