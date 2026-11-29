"""Create local MVS pre-release assets; never uploads or creates tags."""
import argparse
import hashlib
from pathlib import Path, PurePosixPath
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[2]
NOTICE = ('LICENSE', 'docs/mvs/PROVENANCE.md', 'docs/mvs/STUDIO.md')
CLI = ('studio/cli.mjs', 'studio/core.mjs', 'studio/midi.mjs', 'studio/musicxml.py',
       'studio/film.py', 'studio/examples/meow.json', 'studio/examples/meow.musicxml')


def archive(dest, sources):
    with ZipFile(dest, 'x') as bundle:
        for target, source in sorted(sources.items()):
            if not source.is_file() or source.is_symlink():
                raise ValueError(f'패키지에 넣을 일반 파일이 없습니다: {source}')
            entry = ZipInfo(PurePosixPath(dest.stem, target).as_posix())
            entry.create_system = 3
            entry.external_attr = (0o755 if source.stat().st_mode & 0o111 else 0o644) << 16
            bundle.writestr(entry, source.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)


def tree(root):
    if not root.is_dir() or not (root / 'index.html').is_file():
        raise ValueError(f'먼저 웹 빌드를 완료하십시오: {root}')
    return {path.relative_to(root).as_posix(): path for path in root.rglob('*')
            if path.is_file() and not path.name.endswith('.map')
            and path.relative_to(root).parts[0] != 'shows'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path, help='아직 존재하지 않는 결과 폴더')
    parser.add_argument('--combined-web', type=Path, help='검증한 Vite dist 폴더')
    parser.add_argument('--native-cli', type=Path, help='검증한 Linux x86_64 chimera 실행 파일')
    parser.add_argument('--linux-plugin', type=Path, help='검증한 Linux CLAP/VST3 패키지')
    parser.add_argument('--dependency-notices', type=Path, help='검증한 제3자 라이선스 고지')
    args = parser.parse_args()
    if (args.combined_web or args.native_cli) and not args.dependency_notices:
        parser.error('배포 바이너리와 통합 웹에는 제3자 고지가 필요합니다.')
    out = args.out.resolve()
    if out.exists():
        parser.error('기존 출력 폴더를 덮어쓰지 않습니다.')
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.mvs-package-', dir=out.parent) as temp:
        stage = Path(temp)
        subprocess.run(['node', ROOT / 'studio/build.mjs', stage / 'studio'], check=True)
        folders = stage / 'deliver'
        folders.mkdir()
        notices = {name: ROOT / name for name in NOTICE}
        archive(folders / 'MVS-studio-web.zip', {**tree(stage / 'studio'), **notices})
        archive(folders / 'MVS-studio-cli.zip', {**{name: ROOT / name for name in CLI}, **notices})
        third_party = {**notices}
        if args.dependency_notices:
            third_party['THIRD-PARTY-LICENSES.txt'] = args.dependency_notices
        if args.combined_web:
            full = tree(args.combined_web)
            if 'studio/index.html' not in full or not any(k.endswith('.wasm') for k in full):
                parser.error('Vite 빌드에 작업실 또는 WASM이 없습니다.')
            archive(folders / 'MVS-combined-web.zip', {**full, **third_party})
        if args.native_cli:
            data_notices = {name: ROOT / 'public/data' / name
                            for name in ('CMUDICT-LICENSE.txt', 'MANDARIN-PINYIN-LICENSE.txt')}
            archive(folders / 'MVS-chimera-cli-linux-x86_64.zip',
                    {'chimera': args.native_cli, **third_party, **data_notices})
        if args.linux_plugin:
            archive(folders / 'MVS-inherited-plugin-linux-x86_64.zip', {
                'CHIMERA-linux.tar.gz': args.linux_plugin, **notices})
        rows = []
        for path in sorted(folders.iterdir()):
            with path.open('rb') as asset:
                rows.append(f'{hashlib.file_digest(asset, "sha256").hexdigest()}  {path.name}\n')
        (folders / 'SHA256SUMS').write_text(''.join(rows), encoding='ascii', newline='\n')
        folders.rename(out)
    print(f'MVS 릴리즈 후보: {out}')


if __name__ == '__main__':
    main()
