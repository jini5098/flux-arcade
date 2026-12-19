# FLUX ARCADE · CHRONO ECHO

**시간 분신 협동 액션 아케이드 — 설치형 PWA (Progressive Web App)**

- 라이브: https://jini5098.github.io/flux-arcade/
- 런처 + 타이틀 01 `CHRONO ECHO` — Android Chrome에서 **📲 앱 설치**로 홈 화면에 추가하면 오프라인에서도 실행됩니다.

## CHRONO ECHO — 크로노 에코

**12초마다 시간 루프가 한 바퀴 돈다.** 방금 지나간 루프에서 내가 움직이고, 쏘고, 스킬을 쓴 그대로 — 홀로그램 **시간 분신(에코)**이 되어 현재의 나와 함께 싸운다.
루프가 쌓일수록 나 + 에코 1 + 에코 2 + … 최대 5명이 동시에 탄막을 퍼붓는다.

- **공명 콤보 (Resonance)** — 현재의 나와 에코가 가까워지면(168px, 폭주 중 235px) 번개 공명 빔이 이어지고, 빔 위의 적에게 지속 피해 + 연결된 모두의 공격력이 올라간다.
- **⚡ 타임 펄스** — 충격파로 주변 적에게 큰 피해·스턴, 적 탄막 소거. (에코도 되감아서 같이 쓴다!)
- **🌀 에코 폭주** — 6초간 3-way 속사 + 에코 연사 강화, 공명 범위 확대.
- **CHRONO WARDEN** — 5루프(60초)가 끝나면 등장하는 보스. 격파하면 **STAGE CLEAR**.
- 루프가 완료될 때마다 체력 +8 회복.

### 조작

| | 이동 | 스킬 |
|---|---|---|
| 모바일 | 화면 아무 곳이나 터치 드래그 (가상 조이스틱) | ⚡ 타임 펄스 / 🌀 에코 폭주 버튼 (자동 조준 사격) |
| PC | WASD / 방향키 | Space = 타임 펄스 · Shift = 에코 폭주 · Esc = 아케이드로 |

최고 점수·최고 콤보는 `localStorage`에 저장된다.

## 구조 — 모듈형 아케이드

```
index.html                 런처 + PWA 셸
app.js                     런처 카드·설치 버튼·서비스워커
js/registry.js             게임 레지스트리 (FluxArcade.register / launch)
js/audio.js                Web Audio API 합성 효과음
games/chrono-echo/         타이틀 01 모듈 (JS + CSS)
manifest.webmanifest, sw.js, icons/
```

새 게임은 `games/<id>/`에 모듈을 만들고 `FluxArcade.register({ id, title, mount })`만 호출하면 런처 카드와 함께 합류한다.

## PWA

- `manifest.webmanifest`: `name: "FLUX ARCADE · CHRONO ECHO"`, `short_name: "FLUX ARCADE"`, `start_url/scope: "./"`, `display: "standalone"`, 192/512 PNG + maskable 아이콘
- `sw.js`: 상대경로(`./`) 기준 프리캐시, 내비게이션은 network-first → 오프라인 폴백
- 상단 **📲 앱 설치** 버튼: `beforeinstallprompt` 기반, 미지원/이미 설치 시 안내 토스트

## 로컬 실행

```bash
python3 -m http.server 8080
# http://localhost:8080/
```

테스트 훅: `?debug=1`을 붙이면 `window.FluxDebug` (`hurt()`, `win()`, `boss()`)가 열린다. 일반 플레이에는 영향 없음.
