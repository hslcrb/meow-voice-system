# 먀용 작업실 릴리즈 후보

MVS의 배포처는 [hslcrb/meow-voice-system](https://github.com/hslcrb/meow-voice-system)이다. `crates/chimera-plugin/publish.sh`와 `public/install.sh`의 기본 배포처는 **별개인 원본 CHIMERA**다. 이 스크립트들로 MVS를 게시하거나 원본의 서명·공증·시스템 호환성을 MVS에 적용하지 않는다. GitHub Actions 없이 로컬 빌드·검증 후 수동 게시한다.

| 파일 | 실행/용도 |
| --- | --- |
| `MVS-studio-web.zip` | 독립 웹 작업실. 압축을 풀고 해당 폴더를 HTTP로 제공한다. |
| `MVS-studio-cli.zip` | Node.js WAV/HTML·MIDI·LRC CLI와 Python MusicXML 변환기. 예제를 함께 제공한다. |
| `MVS-combined-web.zip` | WASM 성대 실험실과 작업실의 통합 배포. 서버 루트에서 `/`와 `/studio/`를 연다. |
| `MVS-chimera-cli-linux-x86_64.zip` | 상속된 Rust 렌더 CLI. 영어/중국어 사전 내장. 비교·캘리브레이션은 별도 연구 자료와 소스가 필요하다. |
| `MVS-inherited-plugin-linux-x86_64.zip` | 상속된 CLAP과 VST3. 해당 ZIP의 ABI 요구와 설치 안내를 따른다. DAW에 따라 별도 검증이 필요하다. |
| `SHA256SUMS` | 위 파일들의 다이제스트. |

압축을 푼 독립 웹 작업실에서 `python3 -m http.server 8000 --bind 127.0.0.1` 후 `http://127.0.0.1:8000/`을 연다. CLI ZIP을 푼 디렉터리의 예제는 다음과 같이 쓴다.

~~~sh
node studio/cli.mjs validate studio/examples/meow.json
node studio/cli.mjs render studio/examples/meow.json --out example.wav
~~~

## 재현

~~~sh
rustup target add wasm32-unknown-unknown
bun install --frozen-lockfile
bun run build
bun run test
node --test studio/tests/*.test.mjs
cargo build --locked -p chimera-cli --release
tools/release/native-smoke.sh
node tools/release/native-mvs-smoke.mjs
python3 tools/release/plugin-snapshot-test.py
bash crates/chimera-plugin/linux/build.sh --package
bash crates/chimera-plugin/install-test.sh
python3 tools/release/package.py out/mvs-release-candidate \
  --combined-web dist \
  --native-cli target/release/chimera \
  --linux-plugin target/bundled \
  --dependency-notices target/bundled/THIRD-PARTY-LICENSES.txt
(cd out/mvs-release-candidate && sha256sum -c SHA256SUMS)
~~~

Rust·Bun이 없어도 `python3 tools/release/package.py out/mvs-studio-candidate`는 독립 웹/CLI를 만든다. Node.js와 Python이 필요하다. `native-smoke.sh`의 별도 소스 차단 검증은 Linux의 Bubblewrap을 사용한다. `out/`은 소스에 커밋하지 않는다. 소스 스냅샷 ZIP은 Git 이력을 갖지 않으므로 실제 원격 태그가 아니며, 검증한 커밋을 원격 main에서 확인하기 전에는 태그를 발행하지 않는다.

독립 웹·통합 웹을 각각 서빙한 뒤 `studio/tests/browser.py`, `studio/tests/musicxml-browser.py`에 주소를 넘겨 브라우저에서 검증한다. CLAP/VST3는 `tools/release/plugin-factory-smoke.cpp`로 실제 두 바이너리의 로드와 클래스 조회를 검사할 수 있다. 실제 DAW의 오디오·창 동작까지 확인하는 것은 별도다.

## GitHub 등록 전과 후

1. 승인된 GitHub 연결에서 저장소와 최신 main을 확인하고, 로컬 패치를 나누어 PR을 검토·병합한다. 소스 ZIP의 기준점과 원격이 다르면 차이를 검토하고 다시 검증한다.
2. 이미 사용된 태그가 없는지 확인한다. 릴리즈는 명시적으로 MVS 저장소의 검증된 main SHA에만 연결한다.
3. 프리릴리즈 초안에 실제 검증한 파일만 넣는다. Windows/macOS 네이티브 및 실기 DAW 미검증은 본문에 적는다.
4. 초안을 열어 태그·대상·파일 수를 대조한 뒤 게시한다. GitHub에서 파일을 다시 받아 SHA-256을 로컬과 대조한다. 확인할 수 없으면 등록 완료로 보고하지 않는다.
