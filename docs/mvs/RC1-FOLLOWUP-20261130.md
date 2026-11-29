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

한 실행에 새 인스턴스 60개, 오디오 처리 콜백 10,824번(대조 포함). 첫 합성 이벤트는 두 번째 블록의 17번째 프레임에 넣었다. 비무음 조건에서 대조와의 절대 차가 처음 `1e-4`를 넘는 지점은 이 입력보다 **83–121 샘플 뒤**였다. 이는 테스트한 기본 프리셋의 신호 시작 관측치이며 하드웨어 지연이나 전체 음표 타이밍 보증이 아니다. 보컬 피크는 0.75, RMS 약 0.2291–0.2434였고, 격리 홈에서 재실행한 [CSV](evidence/20261130-rc1/release-clap-process.csv)가 바이트 단위로 같았다. 처음에는 작업실이 허용하는 16 kHz를 플러그인도 발성할 것으로 가정해 검사기가 실패했다. 플러그인 계약에 따라 16 kHz를 거절·무음 조건으로 구분해 다시 확인했다. 16 kHz 작업실 결과와 이 플러그인의 최소 샘플률을 혼동하지 않는다.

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
