"""Verify the generated embed table survives a subsequent Vite rebuild."""
import os
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory() as tmp:
    fixture = Path(tmp)
    manifest = fixture / 'crates' / 'chimera-plugin'
    manifest.mkdir(parents=True)
    dist = fixture / 'dist'
    (dist / 'assets').mkdir(parents=True)
    (dist / 'assets/original.js').write_bytes(b'original')
    output = fixture / 'cargo-output'
    output.mkdir()
    build = fixture / 'generate'
    subprocess.run(['rustc', '--edition', '2024', root / 'crates/chimera-plugin/build.rs', '-o', build],
                   env={**os.environ, 'CARGO_MANIFEST_DIR': str(manifest)}, check=True)
    subprocess.run([build], env={**os.environ, 'OUT_DIR': str(output)}, check=True)
    (dist / 'assets/original.js').unlink()
    (dist / 'assets/replacement.js').write_bytes(b'replacement')
    main = fixture / 'main.rs'
    main.write_text('include!(concat!(env!("OUT_DIR"), "/assets.rs"));\n'
                    'fn main() { assert_eq!(ASSETS[0], ("/assets/original.js", '
                    '"text/javascript; charset=utf-8", &b"original"[..])); }\n')
    check = fixture / 'check'
    subprocess.run(['rustc', '--edition', '2024', main, '-o', check],
                   env={**os.environ, 'OUT_DIR': str(output)}, check=True)
    subprocess.run([check], check=True)
print('Plugin embed table retained original asset bytes across dist replacement.')
