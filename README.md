# FLUX ARCADE · CHRONO ECHO × GRAVITY SLING × MIRROR BLADE × CHAIN REACTOR × PULSE BEAT × ROUTE ARCHITECT

**설치형 PWA 아케이드 — 타이틀 01 CHRONO ECHO, 타이틀 02 GRAVITY SLING, 타이틀 03 MIRROR BLADE, 타이틀 04 CHAIN REACTOR, 타이틀 05 PULSE BEAT, 타이틀 06 ROUTE ARCHITECT**

- 라이브: https://jini5098.github.io/flux-arcade/
- Android Chrome에서 **📲 앱 설치**로 홈 화면에 추가하면 오프라인에서도 실행됩니다.
- 런처 카드 여섯 장(`TITLE 01 CHRONO ECHO`, `TITLE 02 GRAVITY SLING`, `TITLE 03 MIRROR BLADE`, `TITLE 04 CHAIN REACTOR`, `TITLE 05 PULSE BEAT`, `TITLE 06 ROUTE ARCHITECT`) — `SLOT 07`은 다음 타이틀 대기 슬롯.

## TITLE 01 — CHRONO ECHO (크로노 에코)

**12초마다 시간 루프가 한 바퀴 돈다.** 방금 지나간 루프에서 내가 움직이고, 쏘고, 스킬을 쓴 그대로 — 홀로그램 **시간 분신(에코)**이 되어 현재의 나와 함께 싸운다.
루프가 쌓일수록 나 + 에코 1 + 에코 2 + … 최대 5명이 동시에 탄막을 퍼붓는다.

- **공명 콤보 (Resonance)** — 현재의 나와 에코가 가까워지면(168px, 폭주 중 235px) 번개 공명 빔이 이어지고, 빔 위의 적에게 지속 피해 + 연결된 모두의 공격력이 올라간다.
- **⚡ 타임 펄스** — 충격파로 주변 적에게 큰 피해·스턴, 적 탄막 소거. (에코도 되감아서 같이 쓴다!)
- **🌀 에코 폭주** — 6초간 3-way 속사 + 에코 연사 강화, 공명 범위 확대.
- **CHRONO WARDEN** — 5루프(60초)가 끝나면 등장하는 보스. 격파하면 **STAGE CLEAR**.
- 루프가 완료될 때마다 체력 +8 회복.

| | 이동 | 스킬 |
|---|---|---|
| 모바일 | 화면 아무 곳이나 터치 드래그 (가상 조이스틱) | ⚡ 타임 펄스 / 🌀 에코 폭주 버튼 (자동 조준 사격) |
| PC | WASD / 방향키 | Space = 타임 펄스 · Shift = 에코 폭주 · Esc = 아케이드로 |

최고 점수·최고 콤보는 `localStorage`(`flux.best.chrono-echo`)에 저장된다.

## TITLE 02 — GRAVITY SLING (그래비티 슬링)

**중력 궤도 역습 액션.** 자동 사격하며 이동하고, 중력 코어(싱귤러리티)로 적의 빨간 탄막을 휘어잡아 아군 탄환으로 역전시킨다.

- **🌀 중력 코어 (Singularity)** — 쿨다운 7초. 적이 밀집한 곳이나 탄막이 몰리는 지점(내 주변 포함)에 중력장(반경 190px, 5초)이 자동 전개된다.
  - 중력장 안의 **적 빨간 탄막**은 휘어져 코어로 빨려들고, 코어에 닿으면 **시안/골드 탄환으로 역전(CONVERT!)**되어 가장 가까운 적을 역공한다. (역전당 +25점, 초신성 게이지 +10)
  - **내 총알**도 중력장을 지나면 가속·커브를 그리며 공격력 ×1.3 + 관통(멀티 히트)으로 강화된다.
  - 중력장 안의 적은 코어로 끌려오며 지속 피해를 받는다.
- **💥 초신성 붕괴 (Supernova)** — 중력 코어에 흡수된 에너지 게이지가 100%가 되면 발동. 화면 전체의 적 탄막을 전부 골드 탄환으로 뒤집어 쏴버리고, 모든 적에게 큰 피해(보스 ×1.8)를 준다.
- **웨이브 & 적** — 16초마다 웨이브 상승.
  - WAVE 1 유영체(드리프터) · WAVE 2 다방향 탄막 적(스피터) · WAVE 3 저격수(조준선 예고 후 고속탄) · WAVE 4 중력 방해자(보라색 오라 안의 탄막은 중력에 저항해 역전 불가)
  - WAVE 5 **SINGULARITY TITAN** — 방사 탄막, 2페이즈부터 회전 스파이럴탄 + 중력 파동(플레이어를 끌어당김), 3페이즈 과부하. 격파 시 **STAGE CLEAR** → **♾ 계속 도전(ENDLESS)** 으로 무한 웨이브에 도전하거나 다시 시작/아케이드로.
- 조작: 모바일 터치 드래그 조이스틱 + 스킬 버튼, PC WASD/방향키 · Space(중력 코어) · Shift(초신성) · Esc(나가기).
- Web Audio API 합성 효과음(중력 코어 전개·중력 윙윙·역전 CONVERT·초신성 폭발·초신성 준비·웨이브·사격·타격·격파·보스 경고·게임오버·클리어), 🔊/🔇 토글(로컬 저장).
- 최고 점수·최고 콤보·최대 역전 수 `localStorage`(`flux.best.gravity-sling`), 런처 카드에 BEST SCORE 반영.

## TITLE 03 — MIRROR BLADE (미러 블레이드)

**스와이프 일섬 & 결계 절단 액션.** 화면을 쓱 그으면 그 방향·길이로 순간 대시하며 검기 궤적이 경로상의 적을 베어 넘긴다.

- **스와이프 대시 슬래시** — 모바일: 화면을 쓱 그으면 그 방향·길이(최소 66 ~ 최대 250px)로 대시. PC: 마우스 드래그, 또는 방향키/WASD로 조준 + `Space`(또는 클릭) 대시. 대시 중 무적 + 경로상 적 베기(웨이브마다 위력 상승).
- **탄막 베기 (PARRY SLASH)** — 대시 중 적 탄환에 부딪히면 피격 대신 **황금 검기로 되받아쳐** 가장 가까운 적에게 반사(파리 수 비례 콤보·점수).
- **거울 결계 절단 (MIRROR SEAL)** — 대시할 때마다 바닥에 빛나는 거울 선분이 남는다(최근 5개, 11초 유지). 선분들이 서로 교차해 **닫힌 도형(삼각형/사각형 등)**을 만들면 그 안의 모든 적을 **한 번에 일섬 처형** + 도형 변 수·처형 수 비례 대량 점수·콤보, 보스에게도 막대한 피해.
- **스킬** — `⚡ 섀도우 크로스`(쿨 9초, 십자·대각 전방위 참격 + 주변 탄막 패리) / `💠 미러 템페스트`(쿨 15초, 3초간 무적 난무 — 적들 사이를 순간 참격하며 탄막 패리).
- **웨이브 & 보스** — WAVE 1 돌진형(차저) → WAVE 2 탄막형(거너) → WAVE 3 방패형(실드너, 전방 가드 — 뒤·패리·결계·스킬로 파훼) → WAVE 4 혼성 부대. WAVE 5 보스 **PRISM SAMURAI** (방사 탄막·조준 탄·스파이럴·IAI 돌진·소환, 3페이즈) 격파 시 **STAGE CLEAR!** → **♾ 계속 도전(ENDLESS)**.
- **손맛·기록** — `js/audio.js` Web Audio 합성음(대시·칼 베기·**패리 팅!**·결계 콰앙·섀도우 크로스·미러 템페스트·보스·클리어), `localStorage` `flux.best.mirror-blade`에 `{ score, combo, seals, parries }` 저장 → 런처 카드 BEST SCORE·MAX COMBO·MAX SEAL 반영.
- 조작: 모바일 스와이프 + 스킬 버튼, PC 마우스 드래그/클릭 · 방향키+`Space` · `Q` 섀도우 크로스 · `E` 미러 템페스트 · `Esc` 나가기.

## TITLE 04 — CHAIN REACTOR (체인 리액터)

**누르고 끌어 조준 → 떼면 기폭 — 연쇄 폭파 퍼즐 (피하기 0%).** 화면에 배치된 에너지 코어들 사이를 손가락/마우스로 누르고 끌어 **SPARK 폭발 반경(점선 원)**을 맞추면, 그 원 안에 들어와 첫 폭발에 바로 닿는 코어가 밝게 하이라이트되고 **떼는 순간** 그 자리에 SPARK가 기폭돼 연쇄 폭발이 퍼지며 닿은 코어들이 팡! 팡! 팡! 차례로 터진다. PC에서는 마우스를 올리기만 해도 같은 미리보기 원이 실시간으로 뜬다. **필드 밖으로 끌어내 떼면 기폭 취소**(기폭 횟수 소모 없음). 스테이지마다 정해진 기폭 횟수 안에 **목표 연쇄 비율(%)** 이상을 터뜨리면 클리어.

- **v1.1 직관성 개선**
  - **조준 미리보기** — 손가락/커서 위치에 SPARK 폭발 반경 점선 원 + 첫 폭발에 닿는 코어 밝은 흰/금 링 하이라이트 + 연결선, 원 아래에 `떼면 기폭! · 코어 N개` 라벨(0개면 노란색 `코어 없음`, 필드 밖이면 분홍색 `✕ 여기서 떼면 취소`).
  - **STAGE 1 입문 가이드** — 시작 시 상단 1줄 `누르고 끌어서 폭발 범위를 맞춘 뒤 떼세요!` + 추천 기폭 지점에 은은하게 반짝이는 **튜토리얼 링**(`👆 여기서 누르고 끌어서 조준!`, 첫 기폭 시 사라짐).
  - **STAGE 1~3 완화** — 기본 기폭 **2회** · 코어 반경 23px(기본 19) · SPARK 반경 66px(기본 58) · 폭발 반경 ×1.12(빔 레인 13.4px). STAGE 4~15는 기존 퍼즐 손맛 그대로(기폭 1~2회 · 코어 19px · SPARK 58px · 폭발 반경 72·62·122·94px).
- **특수 코어 4종**
  - 🔵 **플라즈마 코어** — 기본 원형 폭발 (반경 72px).
  - ⚡ **빔 코어** — 터질 때 가로·세로로 레이저를 쏴 같은 줄(레인 ±12px)의 멀리 있는 코어까지 연쇄 점화(반경 62px).
  - 🧲 **인력 코어** — 폭발 전 0.4초 동안 주변 코어(반경 190px)를 자기 쪽으로 끌어당긴 뒤 크게 폭발(반경 122px) — 코어들이 뭉쳐 다음 연쇄가 이어지기 쉬워진다.
  - 🌟 **증폭 코어** — 폭발 반경 +30%(94px) 및 그 코어의 점수 배율 ×2.
- **스테이지 1~15** — 갈수록 코어 수(9→24)·목표 연쇄 비율(55%→88%)·특수 코어 조합이 다양해지는 퍼즐. STAGE 1~3은 기폭 2회 + 완화 반경, STAGE 4~10은 기폭 1회, STAGE 11~15는 기폭 2회. 기폭마다 연쇄 점수 = `100 × (1 + 0.25 × (연쇄 순번 − 1))`(증폭 코어는 ×2). 목표 달성 시 **1~3스타**(목표 달성 ★ / 목표+12% ★★ / 100% 전멸 ★★★), 실패 시 즉시 재시도 버튼(또는 `R`).
- **♾ 무한 챌린지 (ENDLESS)** — 기폭 4회로 시작, 20개 코어(4종 혼합) 필드. 연쇄가 끝나면 코어 4개 보충, 필드를 100% 전멸시키면 **기폭 +1 보너스**로 새 필드 재생성. 기폭을 모두 쓰면 종료 — 최고 연쇄·최고 점수 경신!
- **손맛 & 음향** — `js/audio.js` Web Audio 합성음: **연쇄 깊이에 따라 펜타토닉 상승 스케일로 음정이 올라가는 연쇄 폭발음**(`chainPop`, 여러 코어가 동시에 터져도 0.04초 간격 아르페지오로 들림), SPARK 점화음, 빔 레이저음, 인력 흡인음·큰 폭발음, 증폭 반짝임, 스테이지 클리어 팡파르, 실패음, 무한 챌린지 시작음.
- **기록** — `localStorage` `flux.best.chain-reactor`에 `{ score, maxChain, bestStage }` 저장 → 런처 카드 BEST SCORE · MAX CHAIN · BEST STAGE 반영(게임 모듈 `comboLabel`·`bestExtra`로 라벨 지정).
- 조작: 모바일 누르고 끌어 조준 → 떼면 기폭(필드 밖에서 떼면 취소) · PC 마우스 호버 미리보기 · 누르고 끌어 떼기 · `R` 재시도 · `M` 음소거 · `Esc` 아케이드로.

## TITLE 05 — PULSE BEAT (펄스 비트)

**네온 신스웨이브 4레인 리듬 액션 — 피하기 0%.** 외부 음원(mp3) 없이 **Web Audio API로 실시간 합성한 BGM**(킥·스네어·하이햇·베이스라인·네온 신스 멜로디)과 박자에 정확히 동기화된 노트가 4개 레인을 타고 히트 라인으로 떨어진다. 첫 탭/키 입력에서 AudioContext를 unlock한다.

- **3곡 수록 (난이도별)**
  - `NEON DAWN` — BPM 112 · EASY — 입문 리듬 (194노트 · 32마디, 4분·8분음표 중심)
  - `CYBER RUSH` — BPM 128 · NORMAL — 8비트 + 더블 노트 (339노트 · 40마디)
  - `HYPERDRIVE` — BPM 144 · HARD — 고속 16비트 · 피버 (563노트 · 44마디)
- **조작** — 모바일: 화면 하단 크게 4분할된 레인 터치 패드(멀티터치, Pointer Events) · PC: `D` `F` `J` `K` 또는 방향키 `←` `↓` `↑` `→` · `M` 음소거 · `Esc` 아케이드로.
- **판정 & 점수** — `PERFECT`(±45ms, 300점) / `GREAT`(±90ms, 180점) / `GOOD`(±135ms, 80점) / `MISS`(콤보 리셋). 실제 점수 = 기본점 × 배수, **10콤보마다 배수 UP**(최대 ×5), **30콤보 FEVER** — 화면 전체가 네온 마젠타로 물들고 레인 빔·칩이 빛난다.
- **STAGE CLEAR 결과 카드** — 곡 완주 시 랭크 `S`(정확도 95%↑) / `A`(88%↑) / `B`(78%↑) / `C`, 정확도 %, `PERFECT`·`GREAT`·`GOOD`·`MISS` 카운트, `MAX COMBO`, `NEW BEST` 배지, **다시 도전 / 곡 선택 / 아케이드로** 버튼.
- **기록** — `localStorage` `flux.best.pulse-beat`에 `{ score, maxCombo, bestRank }` 저장 → 런처 카드 `BEST SCORE` · `MAX COMBO` · `BEST RANK` 반영.
- **음향** — Web Audio 합성 BGM(스케줄러가 16분음표 그리드를 0.22초 선행 예약), 판정 블립(PERFECT/GREAT/GOOD/MISS/FEVER), 곡 완주 팡파르, 🔊/🔇 토글(로컬 저장 `flux.muted` 공유).

## TITLE 06 — ROUTE ARCHITECT (루트 아키텍트)

**실시간 미로 설계 타워디펜스 — 피하기 0%.** 7×9 네온 그리드 보드의 상단 입구 **PORTAL**에서 하단 방어 **CORE**로 적들이 몰려온다. 빈 타일을 탭해 벽/타워를 놓으면 적들의 이동 경로가 **BFS 최단 경로로 즉시 재계산**되어 빛나는 점선으로 보이고, 지그재그 미로로 적을 최대한 먼 길로 돌게 설계할수록 타워가 오래 때린다. 길을 완전히 막는 배치는 자동 차단되며 `"길을 완전히 막을 수 없어요!"` 토스트가 뜬다.

- **타워 4종 & 업그레이드**
  - 🧱 **벽 블록** (15G) — 값싸게 길을 길게 꼬는 블록 (공격 없음 · 업그레이드 없음 · 판매 +10G)
  - ⚡ **펄스 터렛** (40G) — 빠른 단일 연사 (LV1 공격력 9 · 범위 2.25칸 · 0.30초 연사 → LV2 15/2.55/0.26 → LV3 24/2.85/0.22, 업그레이드 35G·60G)
  - ❄️ **프로스트 코일** (55G) — 범위(1.90칸) 내 적 이동속도 **45% 감속** + 약한 냉기 피해 (LV2 50%·2.20칸, LV3 55%·2.50칸, 업그레이드 50G·85G)
  - 💥 **노바 캐논** (80G) — 느리지만 광역 스플래시 폭발 (LV1 30 피해·범위 2.60칸·폭발 1.15칸·1.55초 → LV2 50/2.90/1.35 → LV3 80/3.20/1.55, 업그레이드 70G·120G)
  - 이미 지은 타워를 탭하면 **업그레이드(LV2·LV3) / 판매(70% 환불) 팝업**이 뜬다 (벽은 판매만).
- **웨이브 & 모드** — 시작 골드 100G · CORE 20. 총 **10 웨이브** (W5 중보스 **GATEKEEPER** 620HP · W10 최종 보스 **NEXUS OVERLORD** 2600HP — 보스 HP 바 표시). 웨이브 사이 준비 시간(첫 웨이브 15초 · 이후 8초)이 흐르거나 **▶ 즉시 시작**을 누르면 바로 시작되며, 남은 준비 시간 1초당 2G의 **조기 시작 보너스 골드**를 받는다. **1× / 2× 배속** 토글. W10 클리어 시 **STAGE CLEAR** → **♾ 계속 도전(ENDLESS)** 으로 W11부터 무한 웨이브(웨이브마다 적 HP ×1.3, 5웨이브마다 보스)에 도전. CORE가 0이 되면 GAME OVER / CHALLENGE END.
- **음향** — `js/audio.js` Web Audio 합성음: 타워 설치(`raBuild`)·업그레이드(`raUpgrade`)·판매(`raSell`)·펄스 포격(`raPulse`)·노바 발사/폭발(`raNova`/`raNovaBoom`)·프로스트(`raFrost`)·격파(`raKill`)·거부(`raDeny`)·웨이브 시작(`raWaveStart`)·웨이브 클리어(`raWaveClear`)·보스 경고(`raBossWarn`)·STAGE CLEAR(`raClear`)·게임오버(`raGameOver`).
- **기록** — `localStorage` `flux.best.route-architect`에 `{ score, maxWave }` 저장 → 런처 카드 `BEST SCORE` · `MAX WAVE` 반영.
- 조작: 모바일 하단 4종 타워 버튼 선택 → 빈 타일 탭 설치, 지은 타워 탭 → 업그레이드/판매 팝업 · PC `1`~`4` 타워 선택 · `Space`/`Enter` 즉시 시작 · `T` 배속 · `M` 음소거 · `Esc` 팝업 닫기/아케이드로.

## 구조 — 모듈형 아케이드


```
index.html                 런처 + PWA 셸
app.js                     런처 카드·설치 버튼·서비스워커
js/registry.js             게임 레지스트리 (FluxArcade.register / launch)
js/audio.js                Web Audio API 합성 효과음
games/chrono-echo/         타이틀 01 모듈 (JS + CSS)
games/gravity-sling/       타이틀 02 모듈 (JS + CSS)
games/mirror-blade/        타이틀 03 모듈 (JS + CSS)
games/chain-reactor/       타이틀 04 모듈 (JS + CSS)
games/pulse-beat/          타이틀 05 모듈 (JS + CSS)
games/route-architect/     타이틀 06 모듈 (JS + CSS)
manifest.webmanifest, sw.js, icons/
```

새 게임은 `games/<id>/`에 모듈을 만들고 `FluxArcade.register({ id, title, mount })`만 호출하면 런처 카드와 함께 합류한다.

## PWA

- `manifest.webmanifest`: `name: "FLUX ARCADE · CHRONO ECHO × GRAVITY SLING × MIRROR BLADE × CHAIN REACTOR × PULSE BEAT × ROUTE ARCHITECT"`, `short_name: "FLUX ARCADE"`, `start_url/scope: "./"`, `display: "standalone"`, 192/512 PNG + maskable 아이콘, `?play=chrono-echo` / `?play=gravity-sling` / `?play=mirror-blade` / `?play=chain-reactor` / `?play=pulse-beat` / `?play=route-architect` 바로가기.
- `sw.js`: 상대경로(`./`) 기준 프리캐시 `flux-arcade-v7`(여섯 타이틀 에셋 포함), 내비게이션은 network-first → 오프라인 폴백, 이전 캐시(`flux-arcade-v1`~`v6`)는 activate에서 자동 정리.
- 상단 **📲 앱 설치** 버튼: `beforeinstallprompt` 기반, 미지원/이미 설치 시 안내 토스트.

## 로컬 실행

```bash
python3 -m http.server 8080
# http://localhost:8080/
```

테스트 훅: `?debug=1`을 붙이면 `window.FluxDebug`가 열린다(일반 플레이에는 영향 없음).

- CHRONO ECHO: `hurt()`, `win()`, `boss()`, `echoCount()`
- GRAVITY SLING: `hurt()`, `win()`, `boss()`, `wave(n)`, `charge(n)`, `core(x,y)`, `nova()`, `spawn(type)`, `bullets(n)`, `state()`
- MIRROR BLADE: `hurt()`, `win()`, `boss()`, `wave(n)`, `dash(dx,dy)`, `dashTo(x,y)`, `spawn(type,x,y)`, `bullets(n,x,y,r)`, `cross()`, `tempest()`, `resetCd()`, `clearEnemies()`, `state()`
- CHAIN REACTOR: `menu()`, `start(n)`, `next()`, `endless()`, `spark(x,y)`, `sparkAt(i,dx,dy)`, `simulate(x,y)`, `autoSpark()`, `preview(x,y)`, `aim(x,y,active)`, `cancelAim()`, `win()`, `fail()`, `state()` (`state()`에 조준 `aim` · 미리보기 `preview` · `tutorial` · `mod` · `field` 포함)
- PULSE BEAT: `menu()`, `start(songId)`, `press(lane)`, `autoHit(on)`, `seek(sec)`, `finish(perfect)`(기본 true=남은 노트 전부 PERFECT 처리 후 완주, false=남은 노트 MISS로 완주), `songs()`, `state()`
- ROUTE ARCHITECT: `menu()`, `start()`, `retry()`, `endless()`, `exit()`, `select(type)`, `place(c,r,type)`, `simulatePlace(c,r)`, `tapCell(c,r)`, `cellPx(c,r)`, `upgrade()`, `sell()`, `closePopup()`, `startWave()`, `setPrep(sec)`, `setSpeed(n)`, `toggleSpeed()`, `addGold(n)`, `jumpWave(n)`, `finishWave()`, `killAll()`, `hurtCore(n)`, `path()`, `state()` (`state()`에 `path`·`grid`·`towers`·`enemies`·`shots`·`popup`·`board` 포함)
