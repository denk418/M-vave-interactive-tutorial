# JIANT FM 실기기 튜토리얼

M-VAVE FM-1에 설치한 [JIANT FM](https://github.com/juanjiant-bit/JIANT) 펌웨어를 **실제 기기로 조작하면서** 따라가는 튜토리얼이에요.
단계는 JIANT 인터랙티브 매뉴얼의 튜토리얼(13개 챕터, 86단계)을 쓰고, 마지막에 이 페이지가 덧붙인
**보너스 챕터 2개(Idealism 〈controlla〉 느낌 lo-fi 힙합 비트: T1 드럼 10단계, T2 베이스·T3 코드·T4 벨 15단계)**가 있어요. FM-1이 USB로 보내는 신호를 보고 각 단계를 했는지 자동으로 확인해요.

## 쓰는 법

1. `dist/jiant-live-tutorial.html`을 PC의 **Chrome**이나 **Edge**에서 여세요. 안드로이드 Chrome도 OTG 케이블로 돼요.
2. FM-1을 USB 데이터 케이블로 연결하고 **FM-1 연결**을 누른 다음, MIDI(SysEx) 권한을 허용하세요.
3. 단계마다 나오는 **이 단계의 화면**으로 FM-1을 옮긴 다음 조작하면 확인되고 다음으로 넘어가요.
   확인할 수 없는 조작은 "확인 불가"로 표시되니 해 본 다음 **다음**을 누르세요.

인터넷 연결 없이도 파일 하나로 동작해요. 화면 이름과 설명은 JIANT **V10.8.82** 기준이에요.

### FM-1 없이: 에뮬레이터로 하기

**에뮬레이터로 하기**를 누르면 JIANT 사이트의 브라우저 에뮬레이터(<https://juanjiant-bit.github.io/JIANT/emu/>)가
페이지 오른쪽에 열려요. 패널의 **Switch on**을 누르면 에뮬레이터가 FM-1 대신 연결되고, 단계 확인도 실기기와 같은 방법으로 돼요.
보너스 챕터로 바로 가려면 **controlla 보너스로**를 누르세요.

- 에뮬레이터는 그때그때 JIANT 사이트에서 불러와서 인터넷이 필요해요. 버전은 사이트에 올라간 것(지금은 V10.8.96 미리보기)이라
  V10.8.82 기준 설명과 화면 이름이 조금 다를 수 있어요.
- 에뮬레이터는 JIANT Studio가 쓰는 것과 같은 입구(`window.jiantEmu`, `web/emu/editor-api.h`)로 에디터 프로토콜에 답해요.
  이 페이지는 거기에도 읽는 명령만 보내요.
- 에뮬레이터의 건반은 MIDI로 나오지 않아서 건반 단계는 "확인 불가"예요. 보너스 챕터는 스텝을 읽어서 확인하니 상관없어요.

## 어떻게 확인하나

JIANT의 에디터 프로토콜(`web/EDITOR_PROTOCOL.md`)로 FM-1의 상태를 **읽기만** 해요.
보내는 명령은 INFO, DESC, STEP_GET, NAMES, WATCH, PING, TRACK(인자 없는 조회), TRACK_STEP·TRACK_PARAM(값 없이 읽기만), SCREEN뿐이에요.
설정이나 곡을 바꾸는 명령은 보내지 않아요.

FM-1(V10.8.33 이상)은 **지금 화면**(섹션, 페이지 이름, 누르고 있는 버튼의 레이어)을 알려 줘요(push 43).
어느 버튼이나 노브를 만졌는지는 알려 주지 않아요. 그래서 단계마다 V10.8.82 기준으로 "있어야 할 화면"과
"그 화면에서 일어나야 할 변화"를 정해 두고 확인해요.

| 단계 | 확인 방법 |
| --- | --- |
| 버튼으로 화면 가기 (SEQ, FX, GLO …) | FM-1이 그 섹션·페이지로 바뀜 (이미 거기 있으면 바로 ✓, 자동으로 넘어가지는 않음) |
| SELECT | 같은 섹션 안에서 페이지가 바뀜 |
| KNOB 1–4 | 정해진 화면에서, 버튼을 누르지 않은 채로 값이 바뀜 (CHANGED, STEP_CHANGED). 페이지 이동(SELECT)과 RELOAD(PRESETS, ALGORITHM)는 세지 않음 |
| HOME의 KNOB 1–4 | ECOSYSTEM·BEING에서는 엔진별 노브 표로 **어느 노브인지** 구분 |
| ALGORITHM / PRESETS | RELOAD의 선택 트랙이 바뀌었는지 / 그대로인지 |
| "A 누른 채로 + B" | A의 레이어가 열린 동안(또는 닫히고 3초 안에) B의 변화 |
| 건반 | MIDI OUT의 노트(같은 음이름이면 옥타브 무관) |
| PLAY | TRANSPORT push |
| 드럼 그리드 (보너스 1) | STEP_GET으로 스텝 1–16을 읽어 레인별로 맞는 스텝이 켜졌는지. 템포(75–82)와 SWING도 값으로 확인 |
| 키 (보너스 2) | TRACK_PARAM으로 T2의 ROOT·SCALE·QUANT 값을 읽어서 (멜로디 트랙은 이 값을 같이 써요) |
| 소리 고르기 (보너스 2) | TRACK의 엔진·프리셋 번호를 NAMES(프리셋 이름 목록)로 이름으로 바꿔 BASS, EP·PIANO, BELL이 들어갔는지 |
| 스텝 녹음 (보너스 2) | TRACK_STEP으로 그 트랙의 스텝 1–16을 읽어 맞는 스텝에만 음이 있는지(코드는 2음 이상, 4스텝 이상). REC 대기는 TRACK의 armed로 |
| 필터·센드 (보너스 2) | T3의 EDIT › FILTER에서 CUT이 100 아래로, FX › SENDS에서 REV가 바뀌었는지 |

MASTER(아날로그 볼륨), OCT, 스텝 커서, 저장, FX › TAPE의 노브처럼 USB로 알려 주지 않는 조작은 "확인 불가"로 표시돼요.
스텝 녹음은 음 높이가 아니라 음이 들어간 자리와 개수만 확인해요.
재생 중에 오토메이션이 값을 움직이면 노브 단계가 저절로 확인될 수 있어요.

**신호 모니터 → 로그 복사**로 FM-1이 실제로 보낸 신호를 모을 수 있어요. 확인이 이상한 단계가 있으면 이 로그로 판정 규칙을 고칠 수 있어요.

## 빌드와 테스트

```
git clone --depth 1 https://github.com/juanjiant-bit/JIANT ../juanjiant-bit/jiant
node build.mjs [JIANT 저장소 경로]   # 기본값 ../juanjiant-bit/jiant
node test/run.cjs                    # 가상 FM-1로 Chromium 테스트 (Playwright 필요)
```

JIANT가 업데이트되면 다시 받아서 `node build.mjs`만 돌리면 새 튜토리얼 내용이 들어가요.
단계별 화면과 확인 규칙(`src/app.html`의 `RULES`)은 V10.8.82 기준이라, 새 단계가 생기면 규칙이 생길 때까지 "확인 불가"로 보여요.

`build.mjs`는 JIANT의 `web/manual/tour.js`, `tour.en.js`, `shots/`를 텍스트와 이미지로만 읽어서(실행하지 않음)
`src/app.html`에 넣고, `dist/jiant-live-tutorial.html` 한 파일을 만들어요.

## 라이선스

GPL-3.0-only. 튜토리얼의 단계, 영어 문장, 예시 화면은 JIANT(Copyright (C) 2026 Juan Ignacio Antonucci, GPL-3.0-only)에서 가져왔어요.
보너스 챕터는 이 저장소의 것이고, 원곡을 옮긴 것이 아니라 같은 장르(lo-fi 힙합)의 공식으로 만든 비트예요
(키는 원곡에 알려진 F♯ major와 같은 음을 쓰는 D♯ minor).
