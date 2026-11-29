# infrun — 프로젝트 인수인계 문서 (Handover)

> 이 문서는 새로운 개발자 또는 AI 에이전트가 **첫 세션에서 별도의 코드 역공학 없이 즉시 프로젝트를 이해하고 안전하게 수정·검증·배포**할 수 있도록 작성된 기술 인수인계서입니다.

---

## 1. 프로젝트 개요 및 배포 정보

- **프로젝트명**: `infrun` (`WebXR Sunset Trail Runner`)
- **컨셉**: 단종된 *Happy Run VR*에서 영감을 받은, 앱 설치 없이 브라우저에서 바로 실행되는 무한 골든아워 숲길 트레일 러닝 경험 (데스크톱 · 모바일 가속도계 · WebXR VR 헤드셋 통합 지원)
- **기술 스택**:
  - **Zero-Build 순수 ES Modules**: 번들러나 `package.json` 없이 `index.html`의 `<script type="importmap">`으로 `three@0.164.1` 및 `three/addons/`를 CDN에서 직접 로드
  - **렌더링 / 셰이더**: Three.js WebGL2 PBR + Custom GLSL Shaders + 단일 패스 포스트프로세싱(`TiltShiftPostProcess`)
  - **VR / 센서**: WebXR Device API (`immersive-vr`, `local-floor`, `bounded-floor`, `hand-tracking`), `DeviceMotionEvent`, `DeviceOrientationEvent`
  - **오디오**: Web Audio API 실시간 프로시저럴 신디사이저(10개 테마) + 독립 발소리/환경음 버스 + 커스텀 오디오 파일
  - **프로시저럴 에셋**: Canvas 2D + Sobel 높이-노멀맵 변환을 통한 런타임 PBR 텍스처 합성 (외부 이미지 의존 없음, 단 페이스메이커 기본 GLB만 Three.js r164 공식 CDN 사용)
- **저장소**: `https://github.com/acidsound/infrun` (`main` 브랜치)
- **라이브 배포 (GitHub Pages)**: `https://acidsound.github.io/infrun/` (`main` 브랜치 푸시 시 자동 배포, HTTPS 강제)

---

## 2. 로컬 실행 및 검증 방법

### 2.1 로컬 개발 서버 실행
```bash
python3 -m http.server 8080
```
- 브라우저에서 `http://localhost:8080/` 접속
- **브라우저 ES 모듈 캐시 주의**: 코드 수정 후 검증 시에는 `http://localhost:8080/?t=1`처럼 쿼리 파라미터를 변경하거나 강력 새로고침(Cache Disable)을 사용하세요.

### 2.2 전체 JS 문법 검사 (필수)
빌드 단계가 없으므로 JS 파일을 수정한 뒤에는 반드시 문법 검사를 실행합니다:
```bash
for f in $(find src -name "*.js"); do node --check "$f" || exit 1; done && echo "ALL SYNTAX OK"
```

### 2.3 런타임 디버그 객체 (`window.__INFRUN_DEBUG__`)
`src/main.js`가 브라우저 전역에 `window.__INFRUN_DEBUG__`를 노출합니다:
- 상태 필드: `s` (스플라인 거리 m), `speed` (m/s), `pacerState` (`'INTRO_PASS' | 'DISTANT_RUN' | 'BECKON'`), `pacerLead` (`pacer.s - player.s`), `pacerLoaded`, `pacerBounds`, `zoneName`, `autoFollow`, `mobileMotionEnabled`, `lookMode`
- 바이옴 워프 함수: `window.__INFRUN_DEBUG__.warpToZone(0 | 1 | 2)` (`0`: `Spruce Forest`, `1`: `Sunset Ridge`, `2`: `Moss Creek`)

### 2.4 조작법 요약
- **데스크톱**: `W` / `↑` 달리기 (`+ Shift` 스프린트), `Space` 제자리 조깅 탭, `R` Auto-Run 토글(2배속), `Drag` / `A`·`D` / `←`·`→` 시점 회전, `1`–`3` 바이옴 존 이동, `N` 다음 음악 테마(`1/10`–`10/10`)
- **모바일 웹 (세로 포트레이트 전용)**:
  - `#btn-motion`: 가속도계(`DeviceMotionEvent`) 기반 걷기/조깅/달리기 속도 인식
  - `#btn-look-mode`: 스와이프(`swipe`) ↔ 센서/자이로(`sensor`) 시선 이동 토글
  - `#btn-share`: 4:5 러닝 인증샷 PNG 카드 생성 및 Web Share API 공유/저장
- **WebXR VR**: HMD 수직 바운스 케이던스로 전진 + 시선 방향 조향 + 왼손 손목을 눈으로 올리면 스마트워치 HUD 표시(컨트롤러 없는 세션에서는 바닥 내려다보기 폴백)
- **드래그 앤 드롭**: `.mp3`/`.wav`/`.ogg`/`.m4a` 오디오 파일 또는 커스텀 `.glb`/`.gltf` 페이스메이커 모델

---

## 3. 디렉토리 및 모듈 아키텍처

```text
infrun/
├── index.html                        # Importmap, OG/Twitter 메타태그, 오프닝/포트레이트/HUD UI
├── og-image.jpg                      # 1200x630 Open Graph / X 링크 미리보기 썸네일
├── README.md                         # 프로젝트 소개 및 빠른 사용 가이드
├── HANDOVER.md                       # 기술 인수인계 문서 (현재 파일)
├── docs/
│   └── ENVIRONMENT_ART_UPGRADE.md    # 3D 환경 아트 용어·기법 매핑 및 프롬프트 가이드
├── .agent/
│   └── PROJECT_CONTEXT.md            # AI 세션 시작 시 자동 로드되는 핵심 컨텍스트
└── src/
    ├── config.js                     # 전역 설정 상수 (CONFIG)
    ├── main.js                       # 앱 엔트리, 씬/조명 구성, 오프닝·WebXR·오디오·렌더 루프 오케스트레이션
    ├── shaders/
    │   ├── SharedUniforms.js         # 전역 셰이더 유니폼 및 바이옴별 바람/연무 업데이트
    │   ├── PhysicalSunsetSky.js      # 720m 스카이 돔 GLSL 셰이더 + PMREM 환경맵 베이킹
    │   └── AtmosphereParticles.js    # 320개 GPU 래핑 역광 꽃가루/먼지 입자
    ├── materials/
    │   ├── PBRTextureFactory.js      # Canvas 2D + Sobel 높이-노멀 기반 9종 PBR 텍스처 합성
    │   └── PBRMaterials.js           # 매트 PBR 머티리얼 + 지형 발자국 세로 데칼 + 식생 바람/SSS
    ├── post/
    │   └── TiltShiftPostProcess.js   # 12-tap 틸트시프트 + 6-tap 블룸 + 12-step 틴들 빛줄기 + ACES/그레인
    ├── world/
    │   ├── TrailSpline.js            # 무한 Catmull-Rom 3D 스플라인, 3바이옴 블렌딩, 싱글트랙 지형 단면
    │   ├── TerrainChunkManager.js    # 24m 지형 리본 & 개울 수면 청크 풀링
    │   ├── FoliageManager.js         # 가문비나무/고사리/억새/관목/6색 야생화 InstancedMesh 풀링
    │   ├── LandmarksManager.js       # 3D 노출 나무뿌리/바위/대형 암석 노두/통나무/목교 풀링
    │   └── MigratoryBirds.js         # 2개 V자 편대(총 24마리) GPU 날개짓 철새 InstancedMesh
    ├── entities/
    │   ├── PacerCharacter.js         # Michelle.glb + Xbot.glb 리타게팅 모캡 러너 & 커스텀 GLB 로더
    │   └── PacerAI.js                # 페이스메이커 상태 머신 (INTRO_PASS / DISTANT_RUN / BECKON)
    ├── xr/
    │   ├── LocomotionController.js   # 오프닝/WebXR 6DoF/모바일 가속도계/데스크톱 이동 및 시선 제어
    │   └── VRGlanceHUD.js            # 왼손 XR 컨트롤러 손목 워치 UI + 고개 숙임 바닥 HUD 폴백
    ├── audio/
    │   └── SoundscapeEngine.js       # 10개 다이아토닉 테마 신스 + 핑퐁 딜레이 + 발소리/자연음 버스
    └── ui/
        └── ShareCardGenerator.js     # 1080x1350 (4:5) 라이브 WebGL 스냅샷 공유 카드 생성기
```

### 주요 모듈별 세부 계약 (Subsystem Details)

1. **`index.html` & `og-image.jpg`**
   - Three.js `0.164.1` importmap과 `og:image` / `twitter:card="summary_large_image"` 메타태그를 포함합니다.
   - `#portrait-overlay`: `@media (pointer: coarse) and (orientation: landscape) and (max-height: 600px)`에서 `Portrait Mode Only` 안내를 표시합니다.
   - `#opening-overlay`: 첫 진입 시 표시되는 하단 원탭 시작 버튼(`#btn-start-primary`, `#btn-start-secondary`).
   - `#hud`: 9개 모바일 친화적 아이콘 버튼(`#btn-auto`, `#btn-motion`, `#btn-look-mode`, `#btn-audio`, `#btn-bgm`, `#btn-next-theme` + `#theme-badge`, `#btn-music`, `#btn-music-reset`, `#btn-share`, `#btn-vr`), 좌하단 `#stats`(`#stats-metrics`, `#zone-name`), `#controls-hint`(모바일 `max-width: 640px`에서는 숨김), `#toast` 알림.

2. **`src/config.js` (`CONFIG`)**
   - `TRAIL`: `segmentLength: 12`, `chunkLength: 24`, `chunksAhead: 13`, `chunksBehind: 3`, `pathHalfWidth: 1.35`, `softGuideHalfWidth: 2.3`, `maxPitchDeg: 10`, `maxCurvature: 0.04`
   - `BIOMES`: `zoneLength: 240`, `blendLength: 42`, `names: ['Spruce Forest', 'Sunset Ridge', 'Moss Creek']`
   - `PACER`: `introStartS: -2.2`, `introSpeed: 6.8`, `minLead: 9.5`, `idealLeadMin: 11.5`, `idealLeadMax: 17.5`, `beckonLead: 22.0`, `resumeLead: 16.5`, `baseRunSpeed: 5.2`, `maxRunSpeed: 18.0`, `height: 1.68`
   - `LOCOMOTION`: `bounceThreshold: 0.011`, `minStepHz: 1.1`, `maxStepHz: 3.8`, `maxSpeed: 7.5`, `desktopRunSpeed: 5.2`, `desktopSprintSpeed: 7.4`, `attackTime: 0.22`, `decayTime: 0.75`, `downhillBoost: 0.15`, `uphillPenalty: 0.10`, `eyeHeight: 1.62`
   - `AUDIO`: `bpm: 112`, `masterVolume: 0.85`

3. **`src/main.js`**
   - `renderer`는 `renderer.toneMapping = THREE.NoToneMapping`(데스크톱/모바일은 `TiltShiftPostProcess`에서 ACES 처리)으로 시작하고, WebXR 프레젠팅 중에만 `THREE.ACESFilmicToneMapping` (`exposure: 1.08`)으로 직접 렌더링합니다.
   - `DirectionalLight` 그림자 절두체(`shadowExtent = 22`, `1024×1024`)는 플레이어 위치를 텍셀 크기에 스냅(`snapX`, `snapZ`)해 그림자 반짝임을 방지합니다.
   - `START_S = 36`에서 시작해 `terrainManager.update(START_S)`, `pacerAI.update(0.001, START_S, 0)`, `locomotion.update(0.001, ...)`를 첫 프레임 전에 실행합니다.
   - `autoFollow || locoState.speed >= 2.2`(약 `8.0 km/h`)이고 `!soundscape.isEnabled() && !userMutedAudio`일 때 `soundscape.setEnabled(true, 0.85)`로 음악을 자동 페이드인합니다.
   - `#hud button` 및 `#opening-overlay button`에 `pointerdown`/`touchstart` `e.stopPropagation()`을 걸어 캔버스 드래그와 버튼 탭 충돌을 차단합니다.

4. **`src/shaders/SharedUniforms.js` & `src/shaders/PhysicalSunsetSky.js` & `src/shaders/AtmosphereParticles.js`**
   - `PhysicalSunsetSky`: 상단 알파인 블루(`zenithCol = vec3(0.045, 0.16, 0.42)`), 노을 지평선(`horizCol = vec3(0.48, 0.27, 0.14)`), 제어된 태양 디스크/Mie 글로우, 2겹 FBM 구름, 3중 산악 실루엣을 그리며 `bakeEnvironment(renderer)`로 PMREM 큐브맵을 1회 생성합니다.
   - `AtmosphereParticles`: `uPlayerPos` 기준 `32×9×32m` 박스 내에서 `mod()` 래핑되는 320개 역광 입자.

5. **`src/materials/PBRTextureFactory.js` & `src/materials/PBRMaterials.js`**
   - `PBRTextureFactory.createPBRTextureSet()`은 9종의 텍스처 세트(`dirtTrail`, `mossFloor`, `coniferBark`, `spruceBranch`, `woodlandBush`, `fernFrond`, `wildGrass`, `wildflowerCluster`, `mossyRock`)를 프로시저럴 생성합니다. `wildflowerCluster`는 인스턴스 색상 틴팅이 깔끔하게 먹도록 흰색/크림 꽃잎으로 제작되었습니다.
   - `PBRMaterials`: `terrain` 셰이더 패치는 `vColor.g`로 흙길/이끼를 블렌딩하고, 흙길 위 좌우 세로 트랙(`wornTracks`, `footprints`)과 중앙 풀 라인(`centerSpine`)을 합성합니다. 식생은 `injectFoliageBacklightAndWind`로 바람 흔들림과 역광 SSS(최대 `vec3(0.38)` 클램프)를 적용합니다.

6. **`src/post/TiltShiftPostProcess.js`**
   - `HalfFloatType` 렌더 타깃 + `DepthTexture`를 사용하는 단일 패스 셰이더:
     1. 12-tap 깊이 인식 Scheimpflug 틸트시프트 보케 (`GOLDEN_ANGLE` 회전 샘플링)
     2. 실루엣 보호 6-tap 하이라이트 블룸 (`bloomDepthMask`, 최대 `vec3(0.32)` 클램프)
     3. 12-step 깊이 차폐 틴들 빛줄기 (`airDepth = smoothstep(4.0, 36.0, centerDepth)`, 최대 `vec3(0.38)` 클램프)
     4. 하늘/지상 노출 분리(`exposure = mix(1.04, 0.88, skyExpMask)`) ACES Filmic + 비네팅 + 필름 그레인

7. **`src/world/TrailSpline.js` & `TerrainChunkManager.js` & `FoliageManager.js` & `LandmarksManager.js` & `MigratoryBirds.js`**
   - `TrailSpline`: `12m` 세그먼트 노드 기반 무한 3D Catmull-Rom 스플라인. 중앙 트레일(`|u| <= 1.15m`)은 `-0.15m`로 다져져 있고 가장자리(`1.12..1.65m`)는 `+0.18m` 이끼 턱이 솟아 있습니다. `Moss Creek`(Zone index 2)의 `localS 95..121m` 구간은 목교(`isBridgeAt`)가 생성됩니다.
   - `TerrainChunkManager`: `24m` 청크(`chunksAhead: 13`, `chunksBehind: 3`)와 개울 수면 스트립을 풀링하며, 가로 `uOffsets`는 트레일 주변(`[-2.5, +2.5]`)에 정점을 집중 배치합니다.
   - `FoliageManager`: 청크당 최대 `spruce: 38`, `fern: 60`, `grass: 340`, `shrub: 54`, `flowers: 140` 인스턴스 풀링. `clearing` 사인 곡선으로 주기적 개활지를 형성하고, `PASTEL_FLOWER_PALETTE` 6색(크림슨 양귀비, 라벤더, 하늘색 물망초, 버터크림 카모마일, 블러시 핑크, 민트 세이지)을 적용합니다.
   - `LandmarksManager`: 청크당 `root: 26`, `boulder: 14`, `megaBoulder: 4`, `log: 6`, `bridge: 9` 인스턴스 풀링.
   - `MigratoryBirds`: 총 24마리(13+11) V자 편대 2그룹이 34초 주기로 하늘을 가로지릅니다.

8. **`src/entities/PacerCharacter.js` & `src/entities/PacerAI.js`**
   - `PacerCharacter`: `Michelle.glb` + `Xbot.glb`의 `run`/`idle` 클립을 `SkeletonUtils.retargetClip`으로 리타게팅하고, 발을 `y = 0`에 접지하며 모든 머티리얼을 매트(`roughness >= 0.86`, `metalness = 0.0`)하게 보정합니다.
   - `PacerAI`: `INTRO_PASS` → `DISTANT_RUN`(`minLead: 9.5m`, `idealLeadMin: 11.5m`, `idealLeadMax: 17.5m`) → `BECKON`(`effectiveBeckonLead` 이상 벌어지고 플레이어 속도 `< 1.1 m/s`일 때 뒤돌아 손짓).

9. **`src/xr/LocomotionController.js` & `src/xr/VRGlanceHUD.js`**
   - `LocomotionController`:
     - `cinematicOpening`: 시작 시 로우앵글 스웨이 후 `exitCinematicOpening()` 호출 시 `smoothstep`으로 1인칭 시점 복귀.
     - WebXR 6DoF: `_detectXRJogBounce`로 수직 진동 트로프 감지 → `1.1–3.8Hz` 케이던스 기반 속도(최대 `7.5 m/s`), 컨트롤러 썸스틱 폴백 지원.
     - 모바일 가속도계: `enableMobileMotion()` / `disableMobileMotion()` / `toggleMobileMotion()`. `accelerationIncludingGravity`에서 저역 통과 필터(`_gravity.lerp(acc, 0.08)`)로 중력 벡터를 분리해 수직 전위차(`absVert > 1.05`) 피크와 보폭 주기로 속도를 계산합니다(`_computeMobileMotionSpeed`: `1.45..7.5 m/s`).
     - 시선 제어: `lookMode` (`'swipe'` | `'sensor'`). `autoFollow || mobileMotionEnabled || cinematicOpening` 상태에서 조작 중단 `0.85s` 이후 전방(`forwardDot > 2.0m`)에 있는 페이스메이커로 시선을 부드럽게 복원합니다.
   - `VRGlanceHUD`: `cameraRig`에 `controller 0/1`을 부착하고 `handedness === 'left'`인 컨트롤러로 동적 이동합니다. 워치 법선이 눈 방향과 맞고 거리가 가까울 때(`facingEye > 0.42 && dist < 0.85`) 페이드인되며, 컨트롤러가 없을 때는 `pitchDeg < -52` 바닥 HUD가 폴백으로 작동합니다.

10. **`src/audio/SoundscapeEngine.js`**
    - 10개 다이아토닉 메이저 테마(`THEMES`: Chillout, Synthwave, Future Bass, Uplifting, Chillwave, Ambient Chill), 테마당 `56마디`(112 BPM 기준 약 2분), 전환 시 `_triggerThemeCrossfadeSweep` 로우패스 + 게인 크로스페이드 + 점8분음표 스테레오 핑퐁 딜레이(`delaySendBus`).
    - 독립 버스 구조: `musicBus` / `customBus` / `footstepBus` / `natureBus`가 `masterGain`에 합쳐집니다.
    - `unlock()`으로 첫 사용자 제스처에서 `AudioContext`를 미리 깨워두어 이후 자동 달리기/가속도계 점화 시 막히지 않습니다.

11. **`src/ui/ShareCardGenerator.js`**
    - `captureBlob(webglCanvas, stats)`: 라이브 WebGL 캔버스를 `1080×1350` 4:5 비율로 센터 크롭하고 상·하단 스크림 및 러닝 지표(`km`, `km/h`, `MM:SS`, 구역명, URL)를 합성합니다.
    - `shareOrDownload(blob, stats)`: `navigator.canShare({ files })` 지원 환경에서는 OS 공유 시트를, 그 외에는 PNG 다운로드를 수행합니다.

---

## 4. 핵심 디자인 철학 및 불변 조건 (Design Invariants)

1. **Zero-Build Importmap 유지**: 빌드 툴체인(`vite`, `webpack`, `package.json`)을 임의로 도입하지 마세요. 정적 파일 서버만으로 즉시 실행되어야 합니다.
2. **실사풍 매트 PBR 골든아워 톤**: 모든 자연물·캐릭터 머티리얼은 `roughness >= 0.86`, `metalness = 0.0`의 거친 매트 질감을 유지합니다. 툰 셰이더, 플라스틱 광택, 무거운 디더링, SF/판타지 오브젝트 추가를 금지합니다.
3. **하늘·역광 안전 장치 유지**: `PhysicalSunsetSky`의 상단 알파인 블루와 `TiltShiftPostProcess`의 하늘 노출 분리(`0.88`), 틴들 산란의 공기 깊이 감쇠(`smoothstep(4.0, 36.0, centerDepth)`), 블룸/SSS 상한 클램프(`vec3(0.32)`, `vec3(0.38)`)를 임의로 제거하면 하늘 백화(blowout)나 전경 실루엣 백색 반전이 재발합니다.
4. **불협화음 없는 오디오 화성**: `THEMES`에 새 코드나 멜로디를 추가할 때는 고정 반음 오프셋을 쓰지 말고, 각 코드 객체마다 다이아토닉 음으로 검증된 `pad`, `arp`, `lead` MIDI 배열을 직접 명시하세요.
5. **UI 카피 절제 및 모바일 포트레이트 Fit**: 허구 브랜드명·슬로건·장식 문구 없이 기능적 텍스트와 아이콘만 사용하며, 모바일(`390px` 폭)에서 상단 아이콘 바가 한 화면 안에 안전하게 들어가야 합니다.
6. **상대 경로 원칙**: 문서·주석·코드 어디에도 사용자 홈 디렉터리나 로컬 절대 경로를 기재하지 말고, 항상 저장소 루트 기준 상대 경로만 사용하세요.

---

## 5. 과거 해결된 주요 이슈 및 함정 (Hard-Won Pitfalls — Do Not Repeat)

- **`mergeGeometries` 인덱스 불일치**: `CylinderGeometry`(indexed)와 `IcosahedronGeometry`/`PlaneGeometry`를 섞어 `mergeGeometries`를 호출하면 `null`이 반환됩니다. 반드시 `safeMerge(parts)`처럼 `.toNonIndexed()`로 변환한 뒤 병합하세요.
- **지형/수면 삼각형 와인딩 반전**: 인덱스 순서가 `(a, d, b)`이면 법선이 `-Y`를 향해 백페이스 컬링으로 지형이 사라집니다. 반드시 `+Y` 법선 방향인 `(a, b, d, b, e, d)`(지형) / `(a, b, c, b, d, c)`(수면) 순서를 유지하세요.
- **Mixamo `Michelle.glb` + `Xbot.glb` 90° 엎드림 버그**: 클립을 그대로 재생하면 스켈레톤 축 차이로 캐릭터가 바닥에 엎드립니다. 반드시 `SkeletonUtils.retargetClip(targetSkin, sourceSkin, clip, { hip: 'mixamorigHips', hipInfluence: new THREE.Vector3(0, 1, 0), preservePosition: false, preserveHipPosition: false, names })`와 `new THREE.AnimationMixer(targetSkin)`를 사용하고, 1틱 평가 후 `finalBox.min.y`만큼 Y 접지 보정을 유지하세요.
- **시작 시 공간 바깥 허공 노출 & 180° 카메라 뒤집힘**: 지형 청크는 `s >= 0`부터 생성되므로 플레이어 시작 위치는 뒤쪽 지형 버퍼가 확보된 `START_S = 36`이어야 합니다. 또한 페이스메이커가 뒤에서 출발하는 `INTRO_PASS` 동안 카메라가 뒤로 돌지 않도록 시선 복원은 `forwardDot > 2.0` 조건(전방에 있을 때만 추적)을 유지해야 합니다.
- **WebXR 컨트롤러 좌표계**: `renderer.xr.getController(0/1)`는 `scene`이 아니라 반드시 `cameraRig`에 추가해야 플레이어의 트레일 이동에 맞춰 손목 워치 HUD가 함께 이동합니다.
- **WebGL 스냅샷 검은 화면 방지**: `WebGLRenderer`의 `preserveDrawingBuffer`가 `false`이므로 `shareCard.captureBlob(canvas, ...)`은 반드시 `setAnimationLoop` 내부에서 `render` 호출 직후 동기 실행해야 합니다.
- **모바일 버튼 터치 무응답 방지**: 새 HUD/오버레이 버튼을 추가할 때는 반드시 `pointerdown`과 `touchstart`에서 `e.stopPropagation()`을 호출해 캔버스 드래그 리스너가 탭을 가로채지 않도록 해야 합니다.
