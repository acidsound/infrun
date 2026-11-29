# infrun — 3D 환경 아트 & 절차적 배경 고도화 가이드

이 문서는 `infrun`의 단순 프리미티브 메시와 단조로운 절차적 배경을 개선하기 위해 적용한 **3D 환경 아티스트(Environment Artist) 기법, 실제 코드 위치, 파라미터 튜닝 포인트, 그리고 향후 재사용할 프롬프트 용어집**을 정리한 기록입니다.

---

## 1. 적용된 기법과 코드 매핑 한눈에 보기

| 3D 아티스트 용어 | 적용 목적 | 구현 파일 및 핵심 함수 | 주요 튜닝 포인트 |
| :--- | :--- | :--- | :--- |
| **Tapered Spline / Root Buttresses** | 직선 원통(`CylinderGeometry`) 탈피, 굽고 가늘어지는 줄기와 뿌리 버팀목 | `src/world/FoliageManager.js` (`buildTaperedSplineTube`) | `baseRadii`, `leans`, `buttressCount` |
| **Archetype Variants (3–5종 변형 풀)** | 단일 메시 반복("복붙 느낌") 해소 | `FoliageManager.js` (나무 3종, 고사리 2종, 관목 2종), `LandmarksManager.js` (암석 3종, 뿌리 2종, 통나무 2종) | `CAPS.*PerVariant`, 바이옴별 선택 확률 |
| **Spherical Proxy Normal Transfer** | 평면 알파 카드의 종이장 같은 각진 음영 제거, 볼륨감 있는 입체 셰이딩 | `src/world/FoliageManager.js` (`transferSphericalNormals`) | `blend` (`0.55`~`0.80`), `centerY` |
| **Planar Facets & Stratified Rock** | 감자 모양 `Icosahedron` 대신 각진 절단면과 지층 결이 살아있는 암석 | `src/world/LandmarksManager.js` (`buildStratifiedRockGeometry`) | `planeCount` (`7`~`9`), `strataStep` |
| **Modular Assembly (Kitbashing)** | 통짜 `BoxGeometry` 목교를 개별 널빤지·틈새·보강재 구조로 디테일업 | `src/world/LandmarksManager.js` (`buildBridgeSectionGeo`) | `plankCount` (`11`), 널빤지 랜덤 회전/높이 편차 |
| **Environmental Storytelling / Set Dressing** | 바이옴별 서사 소품 추가 (알파인 돌무더기 Cairn, 부러진 고사목 Snag) | `src/world/LandmarksManager.js` (`buildTrailCairnGeometry`, `buildWeatheredSnagGeometry`) | `CAPS.cairn`, `CAPS.snag`, 스폰 확률 |
| **Ecological Clustering & Blue-Noise Spacing** | 균일 난수(`rand()`) 대신 나무 간 최소 간격 유지 + 큰 나무 주변 군락 형성 | `src/world/FoliageManager.js` (`spawnChunk`) | 최소 거리 제곱(`11.5`), `clusterRadius`, 묘목 확률(`0.26`) |
| **Domain-Warped fBm & Ridged Multifractal** | 주기적 `sin/cos` 파도 지형을 침식된 숲 언덕·계단식 능선으로 전환 | `src/world/TrailSpline.js` (`domainWarpedFbm`, `ridgedNoise2D`) | `scale` (`0.042`), `octaves` (`3`), `reliefScale` |
| **Foreground / Midground / Vista Layering** | 활성 트레일(`44m`) 바깥에 3D 패럴랙스 원경 산맥 2중 링 배치 | `src/world/VistaRidgeLayer.js` (`VistaRidgeLayer`) + `src/main.js` | 링 반경(`215m`, `390m`), `amp`, `hazeAmount` |
| **World-Space Macro Variation & Per-Instance Tinting** | UV 타일링 반복 제거, 인스턴스마다 자연스러운 색·명도 편차 부여 | `src/materials/PBRMaterials.js` (`terrain`, `rock`), `FoliageManager.js` / `LandmarksManager.js` (`setColorAt`) | `macroNoise` 스케일(`0.065`, `0.21`), `SPRUCE_TINTS` / `ROCK_TINTS` |
| **Far-Field CoC Clamping & Aerial Perspective** | 틸트시프트 원거리 뭉개짐 방지 + 대기 원근법으로 깊이감 표현 | `src/post/TiltShiftPostProcess.js` (`computeCoC`, `aerialFactor`) | `farCap` (`mix(0.28, 0.72, nearFactor)`), `maxRadius` (`7.8`), `aerialFactor` (`0.26`) |

---

## 2. 영역별 변경 상세

### 2.1 메시 조형 고도화 (`FoliageManager.js`, `LandmarksManager.js`)
- **가문비나무 3종 아키타입**:
  - `variant 0`: 키가 크고 곧게 뻗은 첨탑형 가문비나무 (Cathedral Spire)
  - `variant 1`: 바람에 살짝 휘고 상단 수관이 비대칭인 고산 소나무 (`Sunset Ridge` 비중 높음)
  - `variant 2`: 뿌리 버팀목이 넓고 하단 가지가 처진 성숙림 가문비나무 + 부러진 하단 죽은 가지(Dead Stubs)
- **구형 노멀 전사 (Spherical Proxy Normals)**: 나뭇잎·관목·고사리 카드의 법선 벡터를 볼륨 중심 기준 구형 법선으로 `0.55~0.80` 블렌딩해, 골든아워 태양광을 받을 때 평면 교차 선이 튀지 않고 덩어리감이 살아납니다.
- **절단면 기반 암석 3종**: 구형 정점을 7~9개의 무작위 벽개 평면(Cleavage Planes)으로 깎아내고 수평 지층(Strata) 단차를 더해 각진 화강암·바위 노두를 생성합니다. 여기에 `PBRMaterials.js`에서 월드 노멀 `+Y` 방향에 이끼 파티나(`upMoss`)를 자동 블렌딩합니다.
- **모듈형 목교 & 서사 소품**: `Moss Creek` 목교는 11장의 개별 널빤지(미세한 틈새·틀어짐)와 하부 세로 보(Stringers), 중간 난간으로 조립됩니다. 또한 `Sunset Ridge` 전망대 구간에는 알파인 돌무더기(Cairn)가, 숲과 개울 개활지에는 부러진 고사목(Weathered Snag)이 배치됩니다.

### 2.2 절차적 다양성 & 3단 깊이 레이어링 (`TrailSpline.js`, `VistaRidgeLayer.js`, `PBRMaterials.js`)
- **지형 노이즈 교체**: `TrailSpline.getTerrainHeightOffset`에서 트레일 본체(`|u| <= 1.15m`)와 이끼 턱(`1.12..1.65m`)은 유지하면서, 바깥쪽 지형을 `domainWarpedFbm` + `ridgedNoise2D`로 전환해 인위적인 사인파 반복을 없앴습니다.
- **생태 군락 배치**: 성숙 나무를 배치할 때 최소 간격 필터로 줄기 겹침을 막고, 배치된 나무 주변 `1.4~3.6m` 반경에 고사리·관목·어린 묘목(Sapling)을 묶어 스폰합니다.
- **3D 패럴랙스 원경 산맥 (`VistaRidgeLayer`)**: 반경 `215m`(중원경 구릉)와 `390m`(원경 고산 능선) 두 겹의 3D 링 메시를 추가해 달릴 때 미세한 패럴랙스 시차가 발생하며, 셰이더에서 계곡 안개(`valleyMist`)와 역광 능선 림 라이트(`rim`)를 처리합니다.
- **매크로 변주 & 인스턴스 색조**: 지형 셰이더에 월드 좌표 기반 2단계 `macroNoise`를 곱해 흙길·이끼의 타일링 패턴을 깨뜨렸고, 꽃뿐만 아니라 모든 나무·줄기·고사리·관목·풀·바위에 채도가 낮은 자연 톤의 `instanceColor`를 적용했습니다.

### 2.3 원거리 뭉개짐 보정 (`TiltShiftPostProcess.js`)
- 기존에는 초점면(`tiltPlane`)이 `5.5~22m`에 고정되어 원거리 산맥과 나무 실루엣이 최대 반경(`10.5px`)으로 심하게 뭉개졌습니다.
- `computeCoC`에 거리 기반 상한(`farCap = mix(0.28, 0.72, nearFactor)`)과 최대 블러 반경 축소(`7.8px`)를 적용해 근경·가장자리의 렌즈 감성은 살리되 원경 실루엣은 또렷하게 유지합니다.
- 대신 거리 `38~260m` 구간에 은은한 **대기 원근법(Aerial Perspective Depth Haze)**을 더해 원경의 깊이감을 공기층으로 표현합니다.

---


### 2.4 6개 바이옴 전이 그래프 & 인과적 세트피스 (`TrailSpline.js`, `TerrainChunkManager.js`, `LandmarksManager.js`, `FoliageManager.js`)
- **바이옴 전이 그래프 (Biome Transition Graph + Variable Pacing)**: 고정 `240m` 3구간 순환을 해제하고, 가변 길이(`180~285m`)와 생태적·지질학적 인접 그래프(`BIOME_TRANSITIONS`)로 5개 바이옴을 자연스럽게 연결합니다.
  - `Spruce Forest (1)` ↔ `Sunset Ridge (2)` / `Moss Creek (3)`
  - `Sunset Ridge (2)` → `Boulder Barrens (4)` / `Cliffside Gorge (5)` / `Spruce Forest (1)`
  - `Boulder Barrens (4)` → `Cliffside Gorge (5)` / `Sunset Ridge (2)`
  - `Cliffside Gorge (5)` → `Moss Creek (3)` / `Boulder Barrens (4)` / `Sunset Ridge (2)`
  - 첫 6개 구간은 `Spruce Forest → Sunlit Meadow → Sunset Ridge → Boulder Barrens → Cliffside Gorge → Moss Creek` 순서로 모든 바이옴을 한 번에 경험할 수 있게 구성했습니다.
- **신규 바이옴 3종**:
  - **`Boulder Barrens` (거석 황무지, 숫자키 `4`)**: 지면이 먼저 건조한 자갈·암반으로 바뀌고 나무가 왜소해지다 사라지는 **단계적 전이대(Staggered Ecotone)**, 고밀도 각진 대형 암석·모놀리스, 돌무더기(Cairn) 배치.
  - **`Cliffside Gorge` (아찔한 절벽 좁은 협곡, 숫자키 `5`)**: 우측(`+u`)은 18~24m 높이의 수직 층상 암벽과 돌출 암석 버트레스, 좌측(`-u`)은 -15m 깊이로 떨어지는 협곡 벼랑과 하부 강물(`TerrainChunkManager` 수면 스트립 + `SoundscapeEngine` 계곡 물소리), 건너편 협곡 반대벽이 시야를 감싸는 좁은 절벽 트레일.
  - **`Sunlit Meadow` (햇살 가득한 넓은 초원, 숫자키 `6`)**: 빽빽한 숲이나 좁은 절벽 협곡을 빠져나올 때 해방감을 주는 완만한 초록 평원. 나무는 원경 외곽으로 물러나고 지면·풀은 생동감 있는 연초록으로 전환되며, 하양·노랑·연분홍 꽃밭(`MEADOW_FLOWER_PALETTE`)이 펼쳐집니다. 하늘·안개·조명(`hemiLight`, `sunLight`, `PhysicalSunsetSky`)이 밝고 청명한 오후 햇살 톤으로 부드럽게 전환되고, `AtmosphereParticles`가 바람에 날려 부유하는 **민들레 홀씨(Dandelion Pappus Fluff)** 셰이더로 변신합니다.
- **인과적 세트피스 (Coupled Set-Pieces)**: `TrailSpline.setPieces`에 구간별로 `creek_bridge`(개울+목교), `monolith_gate`(거석 관문), `gorge_bridge`(협곡 벼랑 횡단 목교)를 예약해 지형·수면·구조물이 항상 개연성 있게 맞물려 생성됩니다.

---


### 2.5 자연스러운 길 디테일 & 전원 초원(Pastoral Meadow) 고도화 (`FoliageManager.js`, `LandmarksManager.js`, `MeadowWindmill.js`, `PBRMaterials.js`)
- **식생 접지 AO & 얕은 연속 잔디 (`buildShortTurfGeometry`, `vGroundAo`)**: 길가에 키 큰 풀이 뻣뻣하게 꽂힌 느낌을 없애기 위해, `0.28~0.38m` 높이의 넓게 퍼진 얕은 잔디 카펫(`shortTurf`)을 추가하고 셰이더에서 뿌리 쪽을 자연스럽게 어둡게(`vGroundAo`) 처리해 지면과의 연속성을 확보했습니다.
- **바이옴별 길가 절제 & 현실감 있는 흙길 디테일**: `Boulder Barrens`와 `Cliffside Gorge`에서는 길가 풀을 억제하고 대신 **유기적으로 구불거리는 흙길 경계 노이즈(`edgeNoise`), 자갈·점토 패치 셰이더(`pebbleSpeck`, `clayPatch`), 그리고 3D 길가 돌멩이 클러스터(`buildTrailPebbleClusterGeo`)**로 길 자체의 촉감과 현실감을 높였습니다.
- **전원 초원 랜드마크 & 색군락 꽃밭 (`Sunlit Meadow`)**:
  - **회전하는 언덕 풍차 (`src/world/MeadowWindmill.js`)**: 초원 언덕 위에 석조 기단·회벽 탑·목재 발코니·4엽 격자 날개 풍차를 배치하고 `uWindStrength`에 맞춰 부드럽게 회전합니다.
  - **목재 울타리 (`buildPastureFenceGeo`)**: 초원 흙길을 따라 좌우 교차로 이어지는 2단 목재 담장을 스플라인 곡률에 맞춰 배치했습니다.
  - **색군락 꽃밭 & 원경 초록 활엽수**: 무작위 점묘 대신 양귀비(붉은색)·데이지/노랑·연분홍·라벤더 색군락 패치(`MEADOW_PATCH_FAMILIES`)로 묶어 배치하고, 원경(`19~40m`)에는 둥근 수관의 초록 활엽수(`buildMeadowBroadleafArchetype`)를 배치했습니다.

---

## 3. 향후 작업 시 바로 쓸 수 있는 3D 아티스트 프롬프트 템플릿

앞으로 새 바이옴(예: 가을 자작나무 숲, 설산, 해안 절벽)이나 신규 프롭을 AI와 함께 추가할 때 아래 블록을 그대로 참고해 지시하면 품질이 안정적으로 유지됩니다.

```text
[Procedural Geometry & Silhouette]
Replace single-primitive props with 3–4 distinct archetype variants per asset.
Break up silhouettes with organic asymmetry: use tapered Catmull-Rom spline trunks with slight lean, flared root buttresses, and broken dead stubs; sculpt rocks with planar cleavage facets, sharp ridges, and horizontal strata rather than smooth noise spheres; assemble man-made timber structures from modular weathered planks with subtle gaps and cross-bracing.
Transfer smooth spherical/hemispherical proxy normals onto foliage alpha cards to eliminate flat paper-card shading.

[Procedural World Variety & Composition]
Replace uniform random scattering with ecological clustering (clumping ferns, shrubs, mossy rocks, and saplings around mature trunks) and blue-noise minimum-spacing rejection.
Drive terrain relief with domain-warped fBm and ridged multifractal noise instead of periodic sine waves.
Maintain foreground/midground/vista 3-layer depth with distant parallax ridges and atmospheric aerial perspective.
Break texture tiling with world-space macro color variation and subtle desaturated per-instance albedo tinting on all foliage and rocks, plus biome-specific environmental storytelling props (e.g., trail cairns, weathered snags).

[Negative Constraints]
Do not use uniform cylinder trunks, smooth potato-shaped icosahedron boulders, identical repeated silhouettes, glossy plastic materials, bright saturated cartoon colors, or heavy far-field tilt-shift blur that smears distant mountain silhouettes.
```

---

## 4. 수정 후 로컬 검증 체크리스트

1. **전체 JS 문법 검사**:
   ```bash
   for f in $(find src -name "*.js"); do node --check "$f" || exit 1; done && echo "ALL SYNTAX OK"
   ```
2. **로컬 실행 및 캐시 우회 확인**:
   ```bash
   python3 -m http.server 8080
   ```
   브라우저에서 `http://localhost:8080/?t=2` 접속 후 콘솔 에러가 없는지 확인합니다.
3. **3개 바이옴 시각 점검**:
   키보드 `1`(`Spruce Forest`), `2`(`Sunset Ridge`), `3`(`Moss Creek`), `4`(`Boulder Barrens`), `5`(`Cliffside Gorge`), `6`(`Sunlit Meadow`) 또는 콘솔에서 `window.__INFRUN_DEBUG__.warpToZone(0..5)`를 호출해 나무 아키타입, 각진 바위·이끼, 목교 널빤지, 돌무더기/고사목, 원경 산맥, 원거리 선명도를 확인합니다.
