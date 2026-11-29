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
