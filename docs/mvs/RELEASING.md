# 먀용 작업실 릴리즈 후보

현재 공개판: [v0.1.0 RC 1](https://github.com/hslcrb/meow-voice-system/releases/tag/mvs-v0.1.0-rc.1). 배포 ZIP 5개와 `SHA256SUMS`를 내려받은 뒤 모든 ZIP을 `sha256sum -c SHA256SUMS`로 확인할 수 있다. 발행 시각·태그 대상·재다운로드 검증은 [RC 1 게시 개발기](DEVLOG.md#2026-11-29-1657-kst--rc-1-github-공개-마감)에 있다.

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

## Windows x64 교차 빌드 (검증용, 배포 목록 제외)

Linux에서 Rust 1.100.1과 MinGW GCC/G++ 14.2를 사용해 CLI EXE와 CLAP/VST3용 DLL을 링크했다. 이 결과는 Windows에서 실행해 확인한 릴리즈 후보가 아니다. 본판은 Windows의 도구 체인과 실제 DAW에서 검증해야 한다.

1. Rust에 `x86_64-pc-windows-gnu` 타깃을 설치한다. MinGW의 x64 GCC, G++, AR를 준비한다. Cargo 링커 및 `CC_x86_64_pc_windows_gnu`, `CXX_x86_64_pc_windows_gnu`, `AR_x86_64_pc_windows_gnu`가 이 도구를 가리켜야 한다.
2. `cargo build --locked -p chimera-cli --release --target x86_64-pc-windows-gnu`를 실행한다.
3. 플러그인에 들어갈 검증된 통합 웹 `dist`를 준비한다. Linux의 케이스 구분 파일시스템에서 상속 의존성이 요청하는 `-lShell32`를 찾을 수 있도록 교차 도구 체인 검색 경로에 `libShell32.a → libshell32.a`를 둔다. `FOLDERID_LocalAppData` 및 `FOLDERID_ProgramFilesCommon`은 `libuuid.a`로 해소한다.
4. 이번 산출물은 링크 명령의 개별 `-lstdc++`를 `-Wl,-Bstatic -lstdc++ -Wl,-Bdynamic`으로 감싸 `libstdc++-6.dll`이 없어도 되게 구성했다. 나머지 라이브러리의 기존 링크 모드를 바꾸지 않는다. `cargo rustc --locked -p chimera-plugin --profile plugin --target x86_64-pc-windows-gnu --lib -- -C link-arg=-luuid`로 빌드한다.
5. Linux에서 `python3 tools/release/windows-pe-smoke.py target/x86_64-pc-windows-gnu/release/chimera.exe target/x86_64-pc-windows-gnu/plugin/chimera_plugin.dll`을 실행한다. PE32+ x64, 콘솔·DLL 구분, CLAP/VST3 진입점, 가져온 DLL 이름과 SHA-256을 기록한다. 실제 DLL 로드나 WAV 생성은 이 정적 검사에 포함되지 않는다.

GNU DLL은 `WebView2Loader.dll`을 직접 요구한다. 검증용 ZIP에는 Microsoft DLL 또는 WebView2 Runtime을 재포장하지 않았고 플러그인 설치 프로그램도 포함하지 않는다. Windows에서 진행할 때는 [Microsoft의 WebView2 배포 지침](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)에 따라 올바른 x64 로더와 Runtime을 준비하거나, 기존 Windows/MSVC 스크립트의 본판 경로를 사용한다.

Windows에서 CLI는 저장소 루트의 `node tools/release/native-mvs-smoke.mjs <chimera.exe 경로>`로 실제 PCM을 확인한다. 플러그인은 DAW의 전용 테스트 프로필에서 초기 검색, 각 포맷 팩토리, MIDI 음성 출력, WebView2 편집창과 재시작을 점검한다. 네이티브 검증이 끝날 때까지 교차 바이너리는 별도 검증용으로 보관한다.
