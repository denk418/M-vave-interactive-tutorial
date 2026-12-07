# JIANT FM 실기기 튜토리얼

M-VAVE FM-1에 설치한 [JIANT FM](https://github.com/juanjiant-bit/JIANT) 펌웨어를 **실제 기기로 조작하면서** 따라가는 튜토리얼이에요.
단계는 JIANT 인터랙티브 매뉴얼의 튜토리얼(13개 챕터, 86단계)을 그대로 쓰고, FM-1이 USB로 보내는 신호를 보고
각 단계를 했는지 자동으로 확인해요.

## 쓰는 법

1. `dist/jiant-live-tutorial.html`을 PC의 **Chrome**이나 **Edge**에서 여세요. 안드로이드 Chrome도 OTG 케이블로 돼요.
2. FM-1을 USB 데이터 케이블로 연결하고 **FM-1 연결**을 누른 다음, MIDI(SysEx) 권한을 허용하세요.
3. 화면에 나온 대로 FM-1을 조작하면 단계가 확인되고 다음으로 넘어가요. 확인이 안 되면 **다음**을 누르세요.

인터넷 연결 없이도 파일 하나로 동작해요.

## 어떻게 확인하나

JIANT의 에디터 프로토콜(`web/EDITOR_PROTOCOL.md`)로 FM-1의 상태를 **읽기만** 해요.
보내는 명령은 INFO, WATCH, PING, DESC, SCREEN뿐이고, 설정이나 곡을 바꾸는 명령은 보내지 않아요.

| 조작 | 확인에 쓰는 신호 |
| --- | --- |
| 버튼 14개 (FX … OCT+) | push 43 (UI): 누른 버튼, 페이지, 레이어 (V10.8.33 이상) |
| KNOB 1–4, SELECT, PRESETS, ALGORITHM, MASTER | CHANGED, RELOAD, STEP_CHANGED, MUTATE, 버튼 없이 바뀐 페이지 |
| 건반 (C4 …) | MIDI OUT의 노트(같은 음이름이면 옥타브 무관), 스텝 녹음의 STEP_CHANGED |
| PLAY | TRANSPORT push, MIDI 시작/정지 |
| "A 누른 채로 + B" | A가 눌려 있거나 A의 레이어가 열린 상태에서 B가 확인될 때 |

이 펌웨어가 보내지 않는 신호에 기대는 단계는 "확인 불가"로 표시되고, **다음**으로 넘어가요.
화면 미러를 지원하는 펌웨어라면 FM-1 화면도 실시간으로 함께 보여요.

**신호 모니터 → 로그 복사**로 FM-1이 실제로 보낸 신호를 모을 수 있어요. 확인이 안 되는 단계가 있으면 이 로그로 판정 규칙을 고칠 수 있어요.

## 빌드와 테스트

```
git clone --depth 1 https://github.com/juanjiant-bit/JIANT ../juanjiant-bit/jiant
node build.mjs [JIANT 저장소 경로]   # 기본값 ../juanjiant-bit/jiant
node test/run.cjs                    # 가상 FM-1로 Chromium 테스트 (Playwright 필요)
```

JIANT가 업데이트되면 다시 받아서 `node build.mjs`만 돌리면 새 튜토리얼 내용이 들어가요.

`build.mjs`는 JIANT의 `web/manual/tour.js`, `tour.en.js`, `shots/`를 텍스트와 이미지로만 읽어서(실행하지 않음)
`src/app.html`에 넣고, `dist/jiant-live-tutorial.html` 한 파일을 만들어요.

## 라이선스

GPL-3.0-only. 튜토리얼의 단계, 영어 문장, 예시 화면은 JIANT(Copyright (C) 2026 Juan Ignacio Antonucci, GPL-3.0-only)에서 가져왔어요.
