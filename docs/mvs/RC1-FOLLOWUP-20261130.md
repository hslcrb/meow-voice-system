# RC 1 공개 산출물 후속 검증 · 2026-11-30 KST

[공개 RC 1](https://github.com/hslcrb/meow-voice-system/releases/tag/mvs-v0.1.0-rc.1) 및 태그 `1b4a0299b89ba0945e30e65288b04e3477b9fe69` 기준이다. 이번 검증은 소스에서 ZIP을 다시 빌드하지 않았다. 앞서 GitHub 사본과 일치 확인한 로컬 배포 파일을 풀어 **실제로 출하한 파일**을 실행했다. 다섯 ZIP SHA-256은 GitHub 에셋 메타데이터와 현재 로컬에서 다시 일치했고 ZIP CRC 검사도 5/5였다. 공개 태그·ZIP에는 손대지 않았다.

## 04시대 · 배포물 세 곳의 믹스와 보컬 스템

Linux x86_64, Node 24.22.3. `MVS-studio-cli` 안의 Node CLI를 별도 임시 작업 디렉터리에서 실행했다. `MVS-studio-web`의 워커 원본과 `MVS-combined-web`의 번들 워커는 각기 별도 Node Worker에서 모듈 그대로 실행했다. 접착 코드는 브라우저의 `self.onmessage`/`postMessage`만 Node 메시지로 연결하며 Float32 버퍼 전송을 사용한다.

| 축 | 범위 |
| --- | --- |
| 출력 샘플률 | 16, 22.05, 24, 32, 44.1, 48, 96 kHz |
| 보컬 | 고양이·사람·혼합의 기본 meow |
| 반주 | 없음 및 32 kHz 합성 PCM16 모노 반주(0.625초) |
| 악보 | 창작 두 음(분해형 한글 1개 포함), 끝 0.5초, 음표 앞뒤 무음 |

42개 조합 × 3개 경로 = 126회 정상 실행. 독립·통합 워커 각각의 믹스 및 보컬 스템을 CLI의 파일과 비교해 **168/168 바이트 일치**했다. 샘플률, 0.5초 또는 0.625초 환산 길이, 유한 샘플, 보컬 앞·뒤 무음, 음표 내 출력도 확인했다. 예를 들어 44.1 kHz의 사람풍 무반주 22,050 프레임 믹스는 `c97da8ff…`이고, 96 kHz 혼합·반주 60,000 프레임 믹스는 `8008bfa3…`이다. 지원하지 않는 샘플률, 너무 이른 끝 시각, 빈 음표는 CLI와 두 워커가 모두 동일한 사유로 거부했다(3조건 × 3경로). 전체 프레임 수와 해시는 [JSON 기록](evidence/20261130-rc1/release-worker-check.json)에 있다.

### 재현

신뢰할 수 있는 RC 1 ZIP과 `SHA256SUMS`를 받아 검산한다. [검사기](evidence/20261130-rc1/release-worker-check.mjs) 및 [메시지 어댑터](evidence/20261130-rc1/worker-adapter.mjs)를 같은 임시 디렉터리에 복사하고, 세 ZIP `MVS-studio-cli.zip`, `MVS-studio-web.zip`, `MVS-combined-web.zip`을 그 아래 `unpack/`에 푼다. `node release-worker-check.mjs`로 실행한다. 제3자 반주, 운영 트래픽 및 네트워크 연결은 필요 없다.

이 결과는 작업실 오프라인 합성과 메시지 경계의 검증이다. 브라우저 DOM·실제 Web Audio·출력 기기·DAW·다른 운영체제, 고양이 음색의 사실성, 한국어 받침 청취 정확도는 여기서 입증하지 않았다. 작업실과 상속 WASM 실험실은 서로 다른 엔진이다.

## 04시대 · 통합 ZIP의 상속 WASM 블록 경계

통합 ZIP에 실제 포함된 `chimera-DY_l_2Zj.wasm`(SHA-256 `c133f8ed39f43bbeb0fc4b7a338f6887049bf383cee3cef20ee24e7053797545`)을 Node의 WebAssembly 엔진에 직접 올렸다. 외부 WASM import 0개, 예상 엔진 함수와 태그의 272 B 제스처 레코드(v1)를 확인했다. 브라우저의 합성 UI나 AudioWorklet을 대신했다는 뜻은 아니다.

태그에 포함된 표준 여섯 시나리오(지속음·조음 변화·남성/여성/아동 음성·예약 해제 및 취소)의 입력 이벤트 샘플 위치를 고정하고 128 프레임 기준을 1·7·512·4096 및 혼합 크기와 비교했다. 48/96 kHz 시나리오에서 **30/30 비교, 총 1,728,000 샘플의 Float32 바이트 일치**, 모든 기준 출력이 유한하고 유효 음향 구간의 출력이 0이 아님을 확인했다. 피크 범위는 약 0.1923–0.7500이었다. [시나리오별 결과](evidence/20261130-rc1/release-wasm-check.json). 초기 시험기는 취소 이벤트 명칭을 잘못 읽어 중단했으며, 태그의 기존 계약에 맞게 시험기만 수정해 전부 재실행했다. 배포 WASM은 수정하지 않았다.

[WASM 검사기](evidence/20261130-rc1/release-wasm-check.mjs)를 위와 같은 디렉터리에 복사한다. RC 소스 Git 저장소에서 다음 두 파일을 읽기 전용으로 준비하고 `node release-wasm-check.mjs`를 실행한다. Rust·Bun으로 다시 빌드하지 않는다.

~~~sh
mkdir -p wasm-input
git -C /path/to/meow-voice-system show 1b4a0299:src/wasm/wire.ts > wasm-input/wire.ts
git -C /path/to/meow-voice-system show 1b4a0299:crates/chimera/tests/golden/voice.json > wasm-input/voice.json
node release-wasm-check.mjs
~~~

이 표는 **같은 배포 WASM 안에서** 블록 크기 변경에 일치함을 보여준다. 네이티브와의 별도 일치, 실기 버퍼 지연, 실시간 CPU 한계, 모든 악보에서의 안정성을 새로 입증한 것은 아니다.

## 04시대 · Linux CLAP을 실제로 활성화하고 오디오 처리

Linux x86_64/glibc 2.41에서 공개 플러그인 ZIP의 `CHIMERA.clap`(SHA-256 `5f16eb25d1b9f5c1c843a3b729e9f9b3f84c5b2cf00ae49735fdc1eb6bb4dce7`)을 작은 오프라인 호스트로 실행했다. 기존 팩토리 열거에 그치지 않고 생성·초기화, 오디오 출력 포트 및 노트 입력 포트 조회, 활성화, 별도 오디오 스레드의 시작·처리·리셋·정지, 비활성화·파괴·언로드까지 확인했다. 기본 2채널 레이아웃과 두 입력 방언(CLAP Note와 MIDI 1.0)을 모두 사용했다.

| 호스트 조건 | 결과 |
| --- | --- |
| 32/44.1/48/96 kHz × 64/128/512 프레임 × 2 방언 | 24/24에서 유한한 비무음, 두 출력 채널 값 일치 |
| 16 kHz × 같은 블록·방언 | 6/6에서 명시적 최소 32 kHz 경고와 완전 무음, 충돌 없음 |
| 이벤트를 하나도 보내지 않은 대조 | 30/30에서 피크 0 |

한 실행에 새 인스턴스 60개, 오디오 처리 콜백 10,824번(대조 포함). 첫 합성 이벤트는 두 번째 블록의 17번째 프레임에 넣었다. 비무음 조건에서 대조와의 절대 차가 처음 `1e-4`를 넘는 지점은 이 입력보다 **83–121 샘플 뒤**였다. 이는 테스트한 기본 프리셋의 신호 시작 관측치이며 하드웨어 지연이나 전체 음표 타이밍 보증이 아니다. 보컬 피크는 0.75, RMS 약 0.2291–0.2434였고, 격리 홈에서 재실행한 [CSV](evidence/20261130-rc1/release-clap-process.csv)가 바이트 단위로 같았다. 처음에는 작업실이 허용하는 16 kHz를 플러그인도 발성할 것으로 가정해 검사기가 실패했다. 플러그인 계약에 따라 16 kHz를 활성화 성공과 별개인 무음 조건으로 구분해 다시 확인했다. 16 kHz 작업실 결과와 이 플러그인의 최소 샘플률을 혼동하지 않는다.

### Linux 재현

[공식 CLAP 헤더 1.2.5](https://github.com/free-audio/clap/tree/0b84cc2cccf4cdbaea3719f8d532e4bc002aa2b2/include/clap)와 [호스트 검사기](evidence/20261130-rc1/release-clap-process.cpp)를 준비한다. 이미 검산한 Linux 플러그인 ZIP을 사용한다.

~~~sh
c++ -std=c++17 -Wall -Wextra -Werror -pedantic -O2 -pthread \
  -I /path/to/clap/include release-clap-process.cpp -ldl -o release-clap-process
test_home=$(mktemp -d)
HOME="$test_home" XDG_CONFIG_HOME="$test_home" \
  ./release-clap-process /absolute/path/to/CHIMERA.clap
rmdir "$test_home" # 생성 파일이 없는 경우에만 제거
~~~

실제 DAW, MIDI 장치, 출력 장치, GUI, Linux VST3의 실시간 오디오, Windows/macOS는 이 검증 범위 밖이다.

## 04시대 · Linux VST3 컴포넌트와 CLAP 파형 대조

배포 VST3 번들 안의 `Contents/x86_64-linux/CHIMERA.so`를 기존 CLAP 시험에 대신 넣은 것이 아니다. 별도 Linux 소형 호스트에서 VST3의 `ModuleEntry`, 팩토리, `IComponent` 및 `IAudioProcessor`로 실행했다. 기본 스테레오 협상, 32비트 처리, 이벤트 버스 활성화, 오프라인 셋업, VST3 노트 온·오프, 비활성화와 언로드를 검사했다. 두 파일은 같은 SHA-256 `5f16eb25…`의 하나의 모듈이며 **서로 다른 플러그인 진입 인터페이스**로 동작한다. 서로 독립적인 엔진을 비교한 것은 아니다.

- 32/44.1/48/96 kHz × 64/128/512 프레임에서 **12/12** 유한한 비무음 스테레오 출력. 16 kHz의 세 조건과 이벤트가 없는 15개 비교군은 완전 무음이었다. VST3 쪽은 인스턴스 30개, 처리 콜백 5,412회(비교군 포함)였다.
- 같은 두 음표를 원래 CLAP Note 경로와 같은 시각·강도로 넣고 좌·우 값이 같은지 확인한 뒤 한 채널씩 비교했다. **15/15 쌍 총 318,735개 Float32 프레임**이 바이너리까지 같았다. 이 수에 16 kHz 무음 세 쌍이 포함된다. 비교 결과와 WAV가 아닌 원시 Float32 해시는 [JSON](evidence/20261130-rc1/release-vst3-clap-parity.json), VST3 조건별 요약은 [CSV](evidence/20261130-rc1/release-vst3-process.csv)에 있다.

[호스트 코드](evidence/20261130-rc1/release-vst3-process.cpp)는 [Steinberg의 공식 VST3 인터페이스 헤더](https://github.com/steinbergmedia/vst3_pluginterfaces/tree/4f547e8e102b47de4a8b8aaf343c73b700786372)를 사용해 컴파일했다. 공식 Validator 자체는 이 환경에 설치되어 있지 않아 실행하지 못했다. 여기서는 인터페이스 일부만 검증했으며 공식 적합성 시험, 실제 DAW·GUI, 물리 출력이나 지연 측정과 구분한다.

~~~sh
# SDK_INCLUDE 아래에 Steinberg 공식 pluginterfaces/가 있어야 한다.
c++ -std=c++17 -Wall -Wextra -Werror -pedantic -O2 -pthread \
  -I "$SDK_INCLUDE" release-vst3-process.cpp -ldl -o release-vst3-process
mkdir -p vst-traces clap-traces
./release-vst3-process /absolute/path/to/CHIMERA.so vst-traces
./release-clap-process /absolute/path/to/CHIMERA.clap clap-traces
diff -r vst-traces clap-traces
~~~

두 호스트에 출력 폴더를 인수로 넘기면 비교용 원시 Float32 파일을 만든다. 위 재현에서 CLAP 호스트는 CLAP Note 결과만 비교 폴더에 쓴다. 생성 음원과 원시 파형은 저장소에 추가하지 않았다.

## 05시대 · Linux 네이티브 CLI 연동과 첫 음표 앞 신호

공개 `MVS-studio-cli.zip`의 `render-native`와 `MVS-chimera-cli-linux-x86_64.zip`의 실제 Rust 실행 파일을 소스 트리와 다른 임시 폴더에서 실행했다. 창작 한글 악보 세 개(앞 여유와 중간 쉼표·명시 끝, 0초에서 이어지는 두 음, 분해형 한글 NFC 정규화)에 대해, 직접 작성한 네이티브 입력으로 Rust CLI를 별도 실행했다. 그 원본 PCM에서 Python 표준 라이브러리로 목표 길이와 스테레오 다운믹스·선형 리샘플링·믹스·PCM16 변환을 따로 계산했다.

- 무반주, 22.05 kHz 모노, 32 kHz 및 96 kHz 스테레오 × 세 악보 = **12/12 일치**, **690,480 PCM16 샘플** 전부 동일. 96 kHz 반주는 보컬보다 긴 상태도 비교했다. 이 비교는 같은 Rust 음원을 사용해 CLI 연결과 후처리를 대조한 것이지, 서로 다른 합성기의 일치나 음질 평가가 아니다.
- 허용되지 않는 샘플률·보컬·조음·길이·가사·음정·세기 9건, 실행 파일 없음·기존 출력 경로·미지원 스템 옵션 3건은 모두 의도한 진단과 종료 코드 2를 반환했다. 기존 파일 내용은 보존됐고 실패로 새 WAV가 생성되지 않았다. 정상과 실패 경로 뒤 네이티브 임시 폴더도 남지 않았다.
- **첫 음표 시작이 WAV의 무음 보장 시점은 아니다.** 무반주 `아·오`의 첫 음표는 250ms인데 최초 비영 샘플은 181.771ms(68.229ms 앞, 시작 전 PCM16 피크 5,251)였다. `먀·용`은 첫 음표 125ms에서 최초 비영 샘플 0.271ms(124.729ms 앞, 피크 14,095)였다. 두 사례 모두 직접 Rust 출력에서도 재현됐다. [태그의 구절 계획기](https://github.com/hslcrb/meow-voice-system/blob/1b4a0299b89ba0945e30e65288b04e3477b9fe69/crates/chimera/src/phonetics/sing.rs)는 자음·활음 등을 박보다 앞에 둘 수 있다. 여기서는 최초 PCM 신호를 계측했으며 모음의 정확한 시작이나 청감일치의 근거는 아니다. 타임라인에 절대 무음이 필요한 사용처는 별도 규약·검사가 필요하다.

[시험기](evidence/20261130-rc1/release-native-check.py)와 [원시 요약 JSON](evidence/20261130-rc1/release-native-check.json)을 남겼다. 같은 배포물로 두 번째 실행한 JSON도 동일했다. 음원은 저장소에 올리지 않았다.

~~~sh
python3 release-native-check.py \
  /path/to/unpacked/MVS-studio-cli \
  /path/to/unpacked/MVS-chimera-cli-linux-x86_64/chimera
~~~

## 05시대 · Linux CLAP 프로젝트 상태 왕복

공개 Linux `CHIMERA.clap`에서 CLAP Params 13개와 State 확장을 조회했다. 호스트가 Gain의 “-12” 텍스트를 플러그인 호스트 값으로 변환한 다음 비활성 인스턴스에서 파라미터 이벤트로 적용했다. 상태를 쓰기 호출당 최대 5바이트, 읽기 호출당 최대 7바이트인 메모리 스트림으로 저장·복구했다. 실행은 격리된 임시 홈에서 진행했고, 기존 인스턴스를 파괴한 뒤 새 인스턴스에 상태를 로드했다.

| 샘플률 / 블록 | 0dB RMS | -12dB RMS | 저장·복원 |
| --- | ---: | ---: | --- |
| 44.1 kHz / 64 | 0.243334022 | 0.061122741 | Float32 완전 일치 |
| 48 kHz / 128 | 0.242764993 | 0.060979807 | Float32 완전 일치 |
| 96 kHz / 512 | 0.240499964 | 0.060410858 | Float32 완전 일치 |

각 상태는 936바이트였다. 복원한 **3/3의 총 84,645 단일 채널 프레임**이 저장 전 -12dB 출력과 바이트 단위로 일치했고, 호스트 읽기 오류를 강제로 반환한 **3/3**은 로드 실패를 보고하고 기본 Gain 및 기본 파형을 유지했다. 각 프레임의 좌우 채널도 동일하다. 두 번째 격리 실행에서 [요약 CSV](evidence/20261130-rc1/release-clap-state.csv) 전체가 동일했다. 상태 내부 형식의 버전 호환성, 여러 파라미터, DAW 프로젝트 및 편집기 상태는 별도다.

[상태 시험기](evidence/20261130-rc1/release-clap-state.cpp)와 [오디오 공통 시험기](evidence/20261130-rc1/release-clap-process.cpp)를 같은 폴더에 두고 위와 같은 공식 CLAP 헤더를 사용한다.

~~~sh
c++ -std=c++17 -Wall -Wextra -Werror -pedantic -O2 -pthread \
  -I /path/to/clap/include release-clap-state.cpp -ldl -o release-clap-state
test_home=$(mktemp -d)
HOME="$test_home" XDG_CONFIG_HOME="$test_home" \
  ./release-clap-state /absolute/path/to/CHIMERA.clap
rmdir "$test_home"
~~~

## 06시대 · Linux VST3 상태는 오디오에 복원되지만 호스트 컨트롤러는 별개

같은 공개 Linux 모듈의 VST3 컴포넌트에서 호스트가 첫 블록의 `IParameterChanges`를 통해 Gain -12dB를 전송했다. 저장은 처리와 비활성화 뒤 `IComponent::getState`, 복원은 새 컴포넌트에서 활성화 전 `IComponent::setState`로 수행했다. 둘은 각각 936B를 쓰고 모두 읽었다. Gain을 음원에 실제로 적용했는지 비교하지 않은 단순 컨트롤러 호출은 검증으로 세지 않았다.

| 샘플률 / 블록 | 기본 RMS | 복원 RMS | 자동화 렌더와 복원 렌더가 완전히 같아지는 첫 프레임(0부터) |
| --- | ---: | ---: | ---: |
| 44.1 kHz / 64 | 0.243334022 | 0.061122741 | 881 |
| 48 kHz / 128 | 0.242764993 | 0.060979807 | 959 |
| 96 kHz / 512 | 0.240499964 | 0.060410858 | 1,919 |

세 복원 렌더 모두 설정한 감쇠를 보여줬고, 약 20ms 뒤부터 자동화·복원 사이 **총 80,886개 한 채널 Float32 프레임이 바이트 단위로 일치**했다. 시작부터 두 출력을 같다고 보지는 않는다. 태그 코드의 Gain 자동화에는 20ms 선형 스무딩이 있다. 호스트 읽기 오류의 3/3은 `setState` 실패와 기본 파형 유지로 처리했다. 격리 홈에서 반복한 [CSV](evidence/20261130-rc1/release-vst3-state.filtered.csv)도 같았다.

**관측된 미해결 경계:** 활성화 전 오디오 컴포넌트의 로드는 성공했으나, 손수 만든 호스트에서 직후 컨트롤러 `getParamNormalized`는 저장한 0.428571433이 아니라 새 인스턴스 기본값 0.714285731이었다. 상태 스트림을 되감아 준 `IEditController::setComponentState`는 Linux에서 `kNotImplemented`(3)를 반환했다. 소리는 복원된 Gain을 따랐지만 이 시점의 컨트롤러 표시는 따라오지 않았다. 실제 DAW가 표시를 어떻게 갱신하는지, 활성화 후 표시, 전체 편집기·설정 호환은 이 시험으로 판단하지 않는다.

[상태 시험기](evidence/20261130-rc1/release-vst3-state.cpp)를 [앞 절 호스트](evidence/20261130-rc1/release-vst3-process.cpp)와 같은 폴더에 두고, 공식 헤더로 다음과 같이 실행한다. 디버그를 stdout에 섞는 공개 래퍼 때문에 CSV 행만 별도로 골랐다.

~~~sh
c++ -std=c++17 -Wall -Wextra -Werror -pedantic -O2 -pthread \
  -I "$SDK_INCLUDE" release-vst3-state.cpp -ldl -o release-vst3-state
test_home=$(mktemp -d)
HOME="$test_home" XDG_CONFIG_HOME="$test_home" \
  ./release-vst3-state /absolute/path/to/CHIMERA.so > state.log
grep -E '^(rate,|[0-9]+,)' state.log
rmdir "$test_home"
~~~

## 06시대 · 배포 MIDI 가져오기와 템포 경계

직접 만든 MIDI 형식 0·1 두 가지와 PPQ 96·480·960을 곱했다. 120→60 BPM 변화를 가로지르는 첫 음, 러닝 상태와 velocity 0의 note-off, 명시적 note-off와 끝 쉼표를 넣었다. 공개 Node CLI의 `midi-list`·`midi-import`, CLI ZIP의 파서와 독립 웹 ZIP의 파서 모듈을 비교했다. 웹 모듈은 Node에서 호출했으므로 브라우저 파일 선택기나 DOM은 검증 범위 밖이다.

- 6/6 가져오기에서 세 경로의 악보가 동일했다. 독립 계산값은 첫 음 시작 0.25초·길이 0.75초, 둘째 시작 1.5초·길이 1초, 끝 쉼표 포함 3초다. 음정·원래 한글 자모·MIDI 세기 비율도 검사했다.
- 잘못된 템포 트랙, 빠진 note-off, 단선율을 넘는 화음, 가사 개수, 없는 트랙의 다섯 조건은 세 경로에서 모두 거부했다. CLI 다섯 실패는 종료 코드 2로 새 파일이 없었고, 기존 출력에 같은 명령을 반복한 정상 악보 여섯 건도 덮어쓰지 않았다.
- [시험기](evidence/20261130-rc1/release-midi-contract.mjs)와 [실측 JSON](evidence/20261130-rc1/release-midi-contract.json). 반복 실행의 결과도 바이트 단위로 동일했다. MIDI 형식 2·SMPTE나 임의의 악보 파일 전부를 지원한다는 주장은 아니다.

~~~sh
node release-midi-contract.mjs \
  /path/to/unpacked/MVS-studio-cli /path/to/unpacked/MVS-studio-web
~~~
