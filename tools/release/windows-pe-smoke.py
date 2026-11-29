"""Check Windows x64 cross artifacts' PE headers and plugin exports with GNU objdump.

This check does not load either file or validate that a Windows loader can resolve its imports.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess


def inspect(path: Path, dll: bool) -> dict:
    text = subprocess.check_output(['objdump', '-f', '-p', str(path)], encoding='utf-8', errors='replace')
    if not re.search(r'^.+:\s+file format pei-x86-64\s*$', text, re.MULTILINE):
        raise ValueError(f'{path.name}: expected Windows x86-64 PE')
    if not re.search(r'^Magic\s+020b\b', text, re.MULTILINE):
        raise ValueError(f'{path.name}: missing PE32+ optional header')
    flags = re.search(r'^Characteristics 0x([0-9a-f]+)\s*$', text, re.MULTILINE | re.IGNORECASE)
    flags = int(flags[1], 16) if flags else 0
    if not flags & 2 or bool(flags & 0x2000) != dll:
        raise ValueError(f'{path.name}: expected {"DLL" if dll else "console EXE"}')
    if not dll and not re.search(r'^Subsystem\s+0*3\s+\(Windows CUI\)', text, re.MULTILINE):
        raise ValueError(f'{path.name}: expected the Windows console subsystem')
    imports = sorted({x.lower() for x in re.findall(r'^\s+DLL Name: (\S+)\s*$', text, re.MULTILINE)})
    if not imports:
        raise ValueError(f'{path.name}: no PE imports found')
    table = text.partition('[Ordinal/Name Pointer] Table')[2].split('\n\n', 1)[0]
    exports = set(re.findall(r'^\s+\[\s*\d+\].*?\s([A-Za-z_]\w*)\s*$', table, re.MULTILINE))
    expected = {'clap_entry', 'GetPluginFactory', 'InitDll', 'ExitDll'} if dll else set()
    if not expected.issubset(exports):
        raise ValueError(f'{path.name}: missing exports: {", ".join(sorted(expected - exports))}')
    with path.open('rb') as f:
        sha256 = hashlib.file_digest(f, 'sha256').hexdigest()
    return {'file': path.name, 'kind': 'dll' if dll else 'console-exe', 'format': 'PE32+ x86-64',
            'bytes': path.stat().st_size, 'sha256': sha256, 'imports': imports, 'exports': sorted(exports)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cli', type=Path)
    parser.add_argument('plugin', type=Path)
    args = parser.parse_args()
    try:
        results = [inspect(args.cli, dll=False), inspect(args.plugin, dll=True)]
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f'{exc}\n')
    print(json.dumps(results, indent=2))


if __name__ == '__main__':
    main()
