# infrun 그래픽 기법 감사표

표는 실제 달리기 화면에서 어떤 비용을 지불하는지 기준으로 읽는다. 예를 들어 Ultra의 간접색은 **화면 안에서 0.95m 이내의 표면색**을 모으는 한 번의 추정이다. 바위 뒤나 화면 밖 나무의 빛이 길로 반사되는 전역 광수송을 푸는 것은 아니다. 반대로 낮은 티어도 실제 햇빛 그림자·기본 PBR과 거리 기반 청크 교체를 사용한다.

### 품질 선택과 실행 경로

HUD의 그래픽 설정 또는 `?quality=low|medium|high|ultra`로 고른다. URL → 저장된 선택 → 기기 기본값 순이다. 저장된 값이 없으면 coarse pointer는 Medium, 나머지는 High. `?adaptive=0`은 같은 해상도 비교, `?grade=agx`는 데스크톱 HDR 합성에서 대체 톤 커브 선택에 쓴다.

| 설정(기기 한도 적용 전) | Low | Medium | High | Ultra |
|---|---:|---:|---:|---:|
| 목표 DPR 상한 / 동적 배율 하한 | 1 / 0.70 | 1.25 / 0.75 | 1.6 / 0.78 | 2 / 0.82 |
| 태양 그림자맵 한 변 / 대기 입자 수 | 512 / 72 | 1024 / 180 | 2048 / 320 | 2048+1536(두 장) / 460 |
| 평면 파이프라인 | 직접 | HDR·FXAA·광선 가시성 | + SSAO·적응노출 | + 화면 간접색 |
| 간접광 버퍼 한 변 배율 / 주변 샘플 수 | — | — | 0.4 / 6 | 0.5 / 12 |
| 국소 수면 반사 캡처 한 변 / 기본 간격 | — | — | 320px / 6프레임 | 512px / 3프레임 |
| 지면 텍스처 샘플링 | 연속 warp | + 3 꼭짓점 stochastic | + 제한 POM 5단계 | + 제한 POM 9단계 |
| 초원 활엽수 수관 삼각형 / 근거리 전환 시작 | 224 / 31m | 448 / 48m | 960 / 78m | 960 / 110m |
| 요청 XR framebuffer 배율 / foveation | 0.85 / 0.8 | 0.95 / 0.65 | 1.0 / 0.5 | 1.05 / 0.4 |

XR에서는 원래 고른 설정의 framebuffer·foveation 요청과 실제 **장면 rank**가 다르다. High나 Ultra로 VR에 들어가도 Medium 장면을 직접 렌더한다. `EXT_color_buffer_float`가 없으면 평면 화면도 직접 렌더로 돌아간다. 이때 화면 공간 AO/GI, 노출 측정, 렌즈 후처리와 planar 반사는 켜지지 않는다. `EXT_disjoint_timer_query_webgl2`가 없으면 GPU 시간은 알 수 없다. 목표 60Hz나 표의 상한값은 테스트 결과가 아니다.

## 검토 범위

첨부 목록의 항목 경계를 그대로 유지했다. 괄호 안 쉼표(단위·렌즈 파라미터)는 나누지 않았고, 서로 다른 분류에 반복된 Cloud Shadows 등은 각각 남겼다. 17개 분류, **345행 / 서로 다른 영문 라벨 344개**다. 중복 라벨은 Cloud Shadows 한 쌍이다. 항목 수는 독립적인 효과 수나 품질 점수가 아니다.

| 분류 | 원문 행 | 적용 | 대체 | 제외 |
|---|---:|---:|---:|---:|
| Lighting | 42 | 10 | 11 | 21 |
| Shadows & Occlusion | 23 | 10 | 13 | 0 |
| Reflections | 13 | 7 | 6 | 0 |
| Ray Tracing & Path Tracing | 15 | 0 | 6 | 9 |
| Materials & Surfaces | 44 | 28 | 11 | 5 |
| Geometry & Detail | 27 | 12 | 7 | 8 |
| Atmosphere & Sky | 20 | 13 | 3 | 4 |
| Water | 12 | 9 | 1 | 2 |
| Foliage & Nature | 16 | 14 | 2 | 0 |
| Post-Processing & Camera | 27 | 12 | 8 | 7 |
| Anti-Aliasing & Upscaling | 13 | 3 | 4 | 6 |
| Animation & Characters | 24 | 6 | 10 | 8 |
| VFX & Physics | 15 | 4 | 4 | 7 |
| Game Feel | 14 | 7 | 2 | 5 |
| Audio | 12 | 9 | 1 | 2 |
| World Building | 17 | 14 | 3 | 0 |
| Performance | 11 | 6 | 3 | 2 |
| **합계** | **345** | **164** | **95** | **86** |

- **적용**: 런타임의 지정 경로에서 실행하는 기법. 셰이더의 이론적 지원만으로 세지 않았다. **대체**: 목표와 관련 있는 구현이 있으나 이름에 해당하는 알고리즘이나 범위를 충족하지 않는다. **제외**: 이 게임에서 호출하지 않는다. 제외 사유는 비용 측정이 아닌 구조적 제약/장르 충돌일 수 있다. WebGL에서 불가능하다는 뜻으로 읽지 않는다.
- **Δ**: 기준 커밋 `84de674` 이후 이 작업에서 해당 기능이나 주된 실행 경로가 바뀐 행. 표시 없는 기존 기능도 검토 대상에 포함했다. 직접 적용 행 중 99개, 대체 행 중 46개가 Δ다. Δ는 모두 새로 만든 알고리즘이라는 뜻이 아니다.
- ¹ L/M/H/U는 Low/Medium/High/Ultra. 평면은 비몰입 브라우저 화면. XR의 장면 디테일은 최소 Low, 최대 Medium이며, 화면 공간 후처리는 꺼진다. Calm/저동작 선호와 HDR 지원 여부도 실제 경로에 영향을 미친다. ² MSAA는 브라우저에 요청하며 HMD framebuffer의 실효 샘플 수는 런타임이 결정한다. ³ 가까운 젖은 수면이 실제 시야에 들어오고 높이·거리 조건을 만족할 때만 로컬 planar capture가 활성화된다.

## 소스를 보는 법

- [M](../src/main.js): 세션·조명·품질·렌더 분기
- [Q](../src/render/QualityProfiles.js): 티어·프레임 예산·GPU 타이머
- [I](../src/post/IndirectLightPass.js): 뷰 공간 AO·색 전이·시간 노출
- [P](../src/post/TiltShiftPostProcess.js): 후처리 합성
- [SF](../src/post/ShaftVisibilityPass.js): 분수 하늘 가시성 및 샤프트 필드
- [S](../src/shaders/PhysicalSunsetSky.js): 하늘·PMREM
- [U](../src/shaders/SharedUniforms.js): 태양·바람·바이옴
- [AP](../src/shaders/AtmosphereParticles.js): GPU 먼지·꽃씨
- [V](../src/world/VistaRidgeLayer.js): 원경 능선
- [XR](../src/xr/XRAtmosphereParity.js): VR 빛줄기
- [T](../src/world/TerrainChunkManager.js): 청크·지면
- [F](../src/world/FoliageManager.js): 식생 생성·인스턴싱
- [L](../src/world/LandmarksManager.js): 교량·바위·소품
- [TR](../src/world/TrailSpline.js): 경로·높이·바이옴
- [MAT](../src/materials/PBRMaterials.js): 표준 소재·역광·바람
- [W](../src/materials/RiverSurface.js): 수면·흐름장·굴절·반사
- [TS](../src/materials/TrailSurface.js): 길 재질·stochastic texturing·POM·절벽의 삼축 매핑
- [G](../src/materials/GroundTexture.js): 주기 흙·자갈 albedo 및 등록된 높이·normal·roughness 필드
- [TEX](../src/materials/PBRTextureFactory.js): 절차적 텍스처 생성
- [GLB](../assets/models/pacer_runner.glb): 기본 캐릭터 자산
- [CH](../src/entities/PacerCharacter.js): 캐릭터·클립·본
- [AI](../src/entities/PacerAI.js): 유도 페이서 상태
- [C](../src/xr/LocomotionController.js): 보행·입력·시선
- [AU](../src/audio/SoundscapeEngine.js): 기존 음악·발소리·환경음
- [SH](../src/render/TrailIrradiance.js): 바이옴별 diffuse LightProbe·3밴드 SH
- [CS](../src/render/TrailShadows.js): 단일 주광 및 Ultra 근원경 cascade
- [CF](../src/materials/CloudField.js): 하늘·지면이 공유하는 구름 밀도장
- [RR](../src/materials/RiverReflection.js): 가까운 강 굽이의 국소 planar 반사

Three.js 0.164.1을 고정한 [import map](../index.html)이 기준이다. [표준 PBR의 GGX·IBL 다중 산란](https://github.com/mrdoob/three.js/blob/r164/src/renderers/shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js), [법선 미분에 따른 기하 거칠기](https://github.com/mrdoob/three.js/blob/r164/src/renderers/shaders/ShaderChunk/lights_physical_fragment.glsl.js), [텍스처 기본 mip 필터](https://github.com/mrdoob/three.js/blob/r164/src/textures/Texture.js)는 엔진 내장 경로다. 별도 자체 구현으로 세지 않았다.

## 전체 기법

### Lighting (42)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 001 | Global Illumination (GI) | 대체 Δ | L–U · 조합별 | [I](../src/post/IndirectLightPass.js)·[SH](../src/render/TrailIrradiance.js)·[S](../src/shaders/PhysicalSunsetSky.js) | 전역 하늘 IBL과 바이옴별 SH를 사용한다. U에서 주변 화면색의 단일 bounce 추정을 보탠다. 월드 공간의 가시성·다중 반사 GI는 아니다. |
| 002 | Real-time GI | 대체 Δ | L–U · 조합별 | [I](../src/post/IndirectLightPass.js)·[SH](../src/render/TrailIrradiance.js)·[S](../src/shaders/PhysicalSunsetSky.js) | 전역 하늘 IBL과 바이옴별 SH를 사용한다. U에서 주변 화면색의 단일 bounce 추정을 보탠다. 월드 공간의 가시성·다중 반사 GI는 아니다. |
| 003 | Baked GI | 대체 Δ | L–U · XR | [SH](../src/render/TrailIrradiance.js) | 바이옴 여섯 곳의 하늘/지면 분포를 시작할 때 SH로 투영한다. 지형이나 오브젝트 간 빛 전달을 베이크한 것은 아니다. |
| 004 | Lightmaps | 제외 | — | [T](../src/world/TerrainChunkManager.js) | **충돌·장면**. 재사용 청크마다 지형이 달라 고유 lightmap UV·베이크 자산이 없다. |
| 005 | Light Probes | 적용 Δ | L–U · XR | [SH](../src/render/TrailIrradiance.js) | 96개 방향에서 미리 투영한 6개 바이옴의 3밴드 SH를 섞어 하나의 Three LightProbe를 갱신한다. 객체 위치별로 여러 탐침을 조회하는 방식은 아니다. |
| 006 | Irradiance Volumes | 대체 Δ | L–U · XR | [SH](../src/render/TrailIrradiance.js) | 조사량을 길의 바이옴 가중치로 보간한다. 3차원 위치·법선별 독립 격자 텍스처가 없다. |
| 007 | DDGI (Dynamic Diffuse Global Illumination) | 제외 | — | [Q](../src/render/QualityProfiles.js) | **성능·구조**. 광선으로 동적으로 업데이트하는 probe 격자와 가시성 데이터가 없다. |
| 008 | Radiance Cache | 제외 | — | [Q](../src/render/QualityProfiles.js) | **성능·구조**. 프레임 간 저장·재투영하는 간접광 캐시가 없다. |
| 009 | Surfel GI | 제외 | — | [Q](../src/render/QualityProfiles.js) | **성능·구조**. 표면 샘플 생성·추적·광 전달이 필요하다. |
| 010 | Voxel GI (VXGI) | 제외 | — | [Q](../src/render/QualityProfiles.js) | **성능·구조**. 실시간 복셀화와 3D radiance 갱신 비용; 스트리밍된 숲을 따로 유지해야 한다. |
| 011 | Screen-Space GI (SSGI) | 적용 Δ | U 평면 | [I](../src/post/IndirectLightPass.js) | 깊이로 뷰 공간 점·법선을 복원하고 반경 0.95m 이내 표면색을 제한적으로 모은다. 단일 간접 확산 근사이며 화면 밖 기여는 없다. |
| 012 | Lumen-style Hybrid GI | 제외 | — | [Q](../src/render/QualityProfiles.js) | **성능·구조**. Lumen의 거리장·surface cache·추적 조합이 없다. |
| 013 | Multi-Bounce Indirect Light | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **성능·구조**. 이전 간접 결과에서 다시 빛을 전달하는 반복 경로가 없다. |
| 014 | Color Bleeding | 적용 Δ | U 평면 | [I](../src/post/IndirectLightPass.js) | 근처 픽셀 색을 법선·거리 조건으로 합산한다. 픽셀을 단순 블러하지 않으며 먼 반사광을 추적하지 않는다. |
| 015 | Sky Light | 적용 | L–U · XR | [M](../src/main.js)·[S](../src/shaders/PhysicalSunsetSky.js) | 하늘을 PMREM 환경맵으로 굽고 반구광을 더한다. |
| 016 | Skylight Occlusion | 대체 Δ | L–U · XR | [SH](../src/render/TrailIrradiance.js)·[I](../src/post/IndirectLightPass.js) | 바이옴의 가상 하늘 개방도·H/U의 화면 공간 차폐를 쓴다. 장면 지오메트리에서 방향별 진짜 하늘 가림을 굽지 않았다. |
| 017 | Bent Normals | 제외 | — | [F](../src/world/FoliageManager.js) | **성능·구조**. 수관의 proxy normal은 잎 조명을 매끄럽게 할 뿐 비차폐 방향을 적분한 bent normal이 아니다. |
| 018 | Spherical Harmonics (SH) Lighting | 적용 Δ | L–U · XR | [SH](../src/render/TrailIrradiance.js) | 월드 방향 96개 표본을 3밴드(9개의 RGB 계수)로 투영하고 바이옴 경계에서 계수를 보간한다. |
| 019 | Image-Based Lighting (IBL) | 적용 Δ | L–U · XR | [M](../src/main.js)·[S](../src/shaders/PhysicalSunsetSky.js)·[W](../src/materials/RiverSurface.js) | 정상 범위에서 캡처한 하늘 PMREM이 표준 PBR에 실제 간접광과 roughness별 반사를 제공한다. H/U 강물도 PMREM을 일부 섞는다. |
| 020 | HDRI Environment Lighting | 대체 Δ | L–U · XR | [S](../src/shaders/PhysicalSunsetSky.js) | 외부 HDRI 파일 대신 HDR 범위의 절차 하늘을 PMREM으로 캡처한다. 이전 720m 반경에서 비어 있던 캡처를 교정했다. |
| 021 | Physical Sun & Sky | 적용 Δ | L–U · XR | [M](../src/main.js)·[S](../src/shaders/PhysicalSunsetSky.js) | 하나의 태양 방향, 약 0.27° 각반경과 공기질량 근사로 하늘과 직사광을 맞춘다. 천체 궤도·다중 산란 통합 모델은 아니다. |
| 022 | Directional Light | 적용 | L–U · XR | [M](../src/main.js) | DirectionalLight가 달리는 방향을 따라 그림자 영역을 이동한다. |
| 023 | Point / Spot / Rect / Area Lights | 제외 | — | [M](../src/main.js) | **충돌·장면**. 주광은 야외의 먼 태양이다. 근거리 광원·면광원이나 LTC 적분을 쓸 발광체가 없다. |
| 024 | LTC Area Lights | 제외 | — | [M](../src/main.js) | **충돌·장면**. 주광은 야외의 먼 태양이다. 근거리 광원·면광원이나 LTC 적분을 쓸 발광체가 없다. |
| 025 | IES Light Profiles | 제외 | — | [M](../src/main.js) | **충돌·장면**. 배광 프로파일을 적용할 실내 등기구가 없다. |
| 026 | Light Functions / Gobos / Cookies | 제외 | — | [M](../src/main.js) | **충돌·장면**. 태양의 실제 수목 그림자를 쓴다. 프로젝터 cookie/gobo 광원은 두지 않았다. |
| 027 | Emissive Lighting | 제외 | — | [M](../src/main.js) | **충돌·장면**. 태양 원반이 밝게 보여도 emissive mesh가 주변을 조명하지 않는다. 조명 소품이 없는 낮 코스. |
| 028 | Practical Lights | 제외 | — | [M](../src/main.js) | **충돌·장면**. 태양 원반이 밝게 보여도 emissive mesh가 주변을 조명하지 않는다. 조명 소품이 없는 낮 코스. |
| 029 | Motivated Lighting | 적용 | L–U · XR | [M](../src/main.js)·[S](../src/shaders/PhysicalSunsetSky.js) | 보이는 하늘의 태양 색·방향을 지형·수관·물에서도 공유한다. |
| 030 | Three-Point Lighting | 제외 | — | [M](../src/main.js) | **충돌·장면**. 러너를 따라 별도 key/fill/rim 세 광원을 두면 야외 태양과 가시 그림자가 어긋난다. |
| 031 | Rim Light | 적용 | L–U · XR | [V](../src/world/VistaRidgeLayer.js) | 산 능선에서 시선·태양 방향과 능선 높이에 따라 따뜻한 테두리 빛을 더한다. |
| 032 | Bounce Card / Fill Light | 대체 Δ | L–U · XR | [M](../src/main.js)·[SH](../src/render/TrailIrradiance.js) | 실물 반사판 대신 HemisphereLight와 바이옴별 SH 분포의 지면색이 그늘을 채운다. |
| 033 | Light Portals | 제외 | — | [M](../src/main.js) | **충돌·장면**. 포털로 샘플링할 실내 개구부가 없다. |
| 034 | Clustered Forward / Deferred Lighting | 제외 | — | [M](../src/main.js) | **성능·구조**. 태양+반구광에 다수 국소광 리스트를 만드는 타일/클러스터 패스는 이득이 없다. |
| 035 | Tiled Lighting | 제외 | — | [M](../src/main.js) | **성능·구조**. 태양+반구광에 다수 국소광 리스트를 만드는 타일/클러스터 패스는 이득이 없다. |
| 036 | Many-Light Sampling | 제외 | — | [M](../src/main.js) | **성능·구조**. 다수 광원에서 샘플을 고를 일이 없다. reservoir·stochastic light 선택 미구현. |
| 037 | ReSTIR | 제외 | — | [M](../src/main.js) | **성능·구조**. 다수 광원에서 샘플을 고를 일이 없다. reservoir·stochastic light 선택 미구현. |
| 038 | MegaLights-style Stochastic Lighting | 제외 | — | [M](../src/main.js) | **성능·구조**. 다수 광원에서 샘플을 고를 일이 없다. reservoir·stochastic light 선택 미구현. |
| 039 | Light Leaking Prevention | 대체 Δ | L–U · XR | [CS](../src/render/TrailShadows.js)·[I](../src/post/IndirectLightPass.js) | 주광 깊이맵은 bias·스냅을 사용하고 화면 공간 간접광은 깊이/법선으로 경계 누광을 줄인다. 완전한 가시성 해법은 아니다. |
| 040 | Physically Based Light Units (Lux, Lumens, Candela) | 대체 | L–U · XR | [M](../src/main.js) | 태양 세기와 노출을 화면에 맞춰 설정했다. 측정 lux/lumen/candela에 보정하지 않았다. |
| 041 | Kelvin Color Temperature | 대체 | L–U · XR | [M](../src/main.js) | 따뜻한 태양과 초원의 중성광을 RGB 보간한다. Kelvin 기반 스펙트럼 변환은 아니다. |
| 042 | Time-of-Day Lighting | 대체 | L–U · XR | [M](../src/main.js)·[S](../src/shaders/PhysicalSunsetSky.js) | 숲·초원의 광색이 이동에 따라 달라진다. 천체 시각을 흘리는 하루 주기는 아니다. |

### Shadows & Occlusion (23)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 043 | Shadow Maps | 적용 Δ | L–U · XR | [M](../src/main.js) | 태양 깊이맵의 필터링으로 수목·캐릭터의 그림자를 바닥에 투사한다. |
| 044 | Cascaded Shadow Maps (CSM) | 적용 Δ | U 평면 | [CS](../src/render/TrailShadows.js) | Ultra는 시점 근·원경 두 구간의 방향광 그림자맵(2048/1536)을 각각 만든다. L/M/H와 XR은 단일 맵. |
| 045 | Cascade Blending | 적용 Δ | U 평면 | [CS](../src/render/TrailShadows.js) | 시점 깊이 15~24m에서 근·원경 햇빛의 가중치 합을 1로 유지해 경계를 혼합한다. |
| 046 | Virtual Shadow Maps | 대체 Δ | L–U · XR | [CS](../src/render/TrailShadows.js) | 단일 고정 맵 또는 Ultra 2-cascade로 대체한다. 그림자 가상 페이지 테이블·희소 할당은 없다. |
| 047 | PCF Soft Shadows | 적용 Δ | L–U · XR | [M](../src/main.js) | 태양 깊이맵의 필터링으로 수목·캐릭터의 그림자를 바닥에 투사한다. |
| 048 | PCSS (Percentage-Closer Soft Shadows) | 대체 | L–U · XR | [M](../src/main.js) | PCF 기반 필터. 차폐물 검색과 거리별 반그림자 폭 계산은 하지 않는다. |
| 049 | Contact Shadows | 적용 Δ | U 평면 | [I](../src/post/IndirectLightPass.js) | 22m 이내 카메라 공간에서 태양 방향으로 5단계의 짧은 광선을 투영하고, 깊이·두께를 검사해 접촉 차폐를 근사한다. 화면 밖의 차폐는 모른다. |
| 050 | Screen-Space Shadows | 적용 Δ | U 평면 | [I](../src/post/IndirectLightPass.js) | 22m 이내 카메라 공간에서 태양 방향으로 5단계의 짧은 광선을 투영하고, 깊이·두께를 검사해 접촉 차폐를 근사한다. 화면 밖의 차폐는 모른다. |
| 051 | Distance Field Shadows | 대체 | L–U · XR | [CS](../src/render/TrailShadows.js) | 수목·러너 형상이 태양 깊이맵에 직접 그림자를 낸다. SDF·캡슐 파라미터는 없다. |
| 052 | Capsule Shadows | 대체 | L–U · XR | [CS](../src/render/TrailShadows.js) | 수목·러너 형상이 태양 깊이맵에 직접 그림자를 낸다. SDF·캡슐 파라미터는 없다. |
| 053 | Ray-Traced Shadows | 대체 Δ | L–U · XR | [CS](../src/render/TrailShadows.js) | L/M/H/XR 단일 지도, Ultra 2단 지도에 짧은 contact ray를 보탠다. 월드 공간 RT 그림자는 아니다. |
| 054 | Cloud Shadows | 적용 Δ | U 평면 | [CF](../src/materials/CloudField.js)·[TS](../src/materials/TrailSurface.js)·[S](../src/shaders/PhysicalSunsetSky.js) | 하늘과 같은 밀도장을 지형 정점에서 태양 방향으로 두 번 샘플해 directDiffuse/directSpecular를 감쇠한다. 수신 대상은 지형이며 페이서·수목·바위에는 투사하지 않는다. |
| 055 | Shadow Bias / Slope Bias | 적용 Δ | L–U · XR | [M](../src/main.js) | sunLight.shadow.bias와 normalBias로 깊이 충돌과 그림자 뜨기를 절충한다. |
| 056 | Ambient Occlusion (AO) | 적용 Δ | L–U · XR | [MAT](../src/materials/PBRMaterials.js)·[I](../src/post/IndirectLightPass.js) | 풀 뿌리·홈의 재질 감광은 전 티어, 주변 기하에서 읽은 SSAO는 평면 High/Ultra만 사용한다. |
| 057 | SSAO | 적용 Δ | H/U 평면 | [I](../src/post/IndirectLightPass.js)·[P](../src/post/TiltShiftPostProcess.js) | H: 가로·세로 0.4배/6 이웃, U: 0.5배/12 이웃의 깊이 기반 차폐를 거리·법선으로 제한하고 깊이 경계에서 업샘플한다. |
| 058 | HBAO+ | 대체 Δ | H/U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 같은 접지 음영 목적의 국소 깊이 샘플. 지평각 적분 HBAO+/GTAO는 아니다. |
| 059 | GTAO | 대체 Δ | H/U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 같은 접지 음영 목적의 국소 깊이 샘플. 지평각 적분 HBAO+/GTAO는 아니다. |
| 060 | Ray-Traced AO (RTAO) | 대체 Δ | H/U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 실시간 화면 깊이 음영을 사용한다. 광선 추적 또는 거리장을 만들지 않는다. |
| 061 | Distance Field AO | 대체 Δ | H/U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 실시간 화면 깊이 음영을 사용한다. 광선 추적 또는 거리장을 만들지 않는다. |
| 062 | Baked AO | 대체 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 채널·정점 높이의 루트 음영. 외부 베이크 occlusion texture/UV2는 없다. |
| 063 | Specular Occlusion | 대체 Δ | H/U 평면 | [I](../src/post/IndirectLightPass.js)·[P](../src/post/TiltShiftPostProcess.js) | 합성 단계에서 장면색을 함께 감광한다. 별도의 specular lobe와 diffuse 가시성을 분리하지 않는다. |
| 064 | Micro-Shadowing | 대체 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 자갈·지면의 normal과 홈 감광으로 미세 대비를 준다. 높이 기반 자기 그림자는 아니다. |
| 065 | Horizon-Based Occlusion | 대체 Δ | H/U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 같은 접지 음영 목적의 국소 깊이 샘플. 지평각 적분 HBAO+/GTAO는 아니다. |

### Reflections (13)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 066 | Screen-Space Reflections (SSR) | 대체 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[S](../src/shaders/PhysicalSunsetSky.js)·[RR](../src/materials/RiverReflection.js) | 고체는 전역 환경맵, 수면은 해석 하늘 및 H/U의 PMREM·국소 planar 장면 반사를 사용한다. SSR·Hi-Z·로컬 cubemap 보정·RT는 아니다. |
| 067 | Hi-Z SSR | 대체 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[S](../src/shaders/PhysicalSunsetSky.js)·[RR](../src/materials/RiverReflection.js) | 고체는 전역 환경맵, 수면은 해석 하늘 및 H/U의 PMREM·국소 planar 장면 반사를 사용한다. SSR·Hi-Z·로컬 cubemap 보정·RT는 아니다. |
| 068 | Reflection Probes | 적용 | L–U · XR | [S](../src/shaders/PhysicalSunsetSky.js) | 하늘 장면을 PMREM으로 캡처한 전역 반사 하나. 이동 물체·영역별 로컬 캡처는 아니다. |
| 069 | Reflection Captures | 적용 | L–U · XR | [S](../src/shaders/PhysicalSunsetSky.js) | 하늘 장면을 PMREM으로 캡처한 전역 반사 하나. 이동 물체·영역별 로컬 캡처는 아니다. |
| 070 | Box-Projected / Parallax-Corrected Cubemaps | 대체 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[S](../src/shaders/PhysicalSunsetSky.js)·[RR](../src/materials/RiverReflection.js) | 고체는 전역 환경맵, 수면은 해석 하늘 및 H/U의 PMREM·국소 planar 장면 반사를 사용한다. SSR·Hi-Z·로컬 cubemap 보정·RT는 아니다. |
| 071 | Planar Reflections | 적용 Δ | H/U 평면³ | [RR](../src/materials/RiverReflection.js)·[W](../src/materials/RiverSurface.js)·[T](../src/world/TerrainChunkManager.js) | 가장 가까운 가시 젖은 강 후보의 수평면에서 반전 카메라·oblique clip으로 실제 장면을 캡처한다. H:320px/6프레임, U:512px/3프레임. 시점–선택 수면 높이 차가 >8m이면 캡처하지 않으며 프래그먼트는 6~8m에서 감쇠한다. 전구간 단일 거울은 아니다. |
| 072 | Ray-Traced Reflections | 대체 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[S](../src/shaders/PhysicalSunsetSky.js)·[RR](../src/materials/RiverReflection.js) | 고체는 전역 환경맵, 수면은 해석 하늘 및 H/U의 PMREM·국소 planar 장면 반사를 사용한다. SSR·Hi-Z·로컬 cubemap 보정·RT는 아니다. |
| 073 | Hybrid Reflections (SSR + RT Fallback) | 대체 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[S](../src/shaders/PhysicalSunsetSky.js)·[RR](../src/materials/RiverReflection.js) | 고체는 전역 환경맵, 수면은 해석 하늘 및 H/U의 PMREM·국소 planar 장면 반사를 사용한다. SSR·Hi-Z·로컬 cubemap 보정·RT는 아니다. |
| 074 | Stochastic SSR | 대체 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[S](../src/shaders/PhysicalSunsetSky.js)·[RR](../src/materials/RiverReflection.js) | 고체는 전역 환경맵, 수면은 해석 하늘 및 H/U의 PMREM·국소 planar 장면 반사를 사용한다. SSR·Hi-Z·로컬 cubemap 보정·RT는 아니다. |
| 075 | Glossy Reflections | 적용 | L–U · XR | [W](../src/materials/RiverSurface.js)·[MAT](../src/materials/PBRMaterials.js) | 수면의 시선각 반사율·태양 광택 및 표준 재질의 거칠기별 환경 반사가 보인다. |
| 076 | Fresnel | 적용 | L–U · XR | [W](../src/materials/RiverSurface.js)·[MAT](../src/materials/PBRMaterials.js) | 수면의 시선각 반사율·태양 광택 및 표준 재질의 거칠기별 환경 반사가 보인다. |
| 077 | Specular Highlights | 적용 | L–U · XR | [W](../src/materials/RiverSurface.js)·[MAT](../src/materials/PBRMaterials.js) | 수면의 시선각 반사율·태양 광택 및 표준 재질의 거칠기별 환경 반사가 보인다. |
| 078 | Specular Anti-Aliasing | 적용 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[MAT](../src/materials/PBRMaterials.js) | 표준 PBR의 기하 법선 미분 기반 roughness와 수면의 mip-filtered slope 입력, 원거리 glint 축소로 고주파 광택을 제한한다. 자체 시간축 specular AA는 아니다. |

### Ray Tracing & Path Tracing (15)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 079 | Hardware Ray Tracing | 제외 | — | [Q](../src/render/QualityProfiles.js) | **플랫폼**. 현재 WebGL 렌더러는 하드웨어 RT/inline query·네이티브 가속구조를 노출하지 않는다. |
| 080 | Ray Queries / Inline Ray Tracing | 제외 | — | [Q](../src/render/QualityProfiles.js) | **플랫폼**. 현재 WebGL 렌더러는 하드웨어 RT/inline query·네이티브 가속구조를 노출하지 않는다. |
| 081 | BVH (Bounding Volume Hierarchy) | 제외 | — | [Q](../src/render/QualityProfiles.js) | **성능·구조**. CPU/셰이더 BVH 자체는 가능하나, 현재 광선 질의 소비자가 없어 스트리밍 숲의 트리를 구축하지 않는다. |
| 082 | TLAS / BLAS | 제외 | — | [Q](../src/render/QualityProfiles.js) | **플랫폼**. 현재 WebGL 렌더러는 하드웨어 RT/inline query·네이티브 가속구조를 노출하지 않는다. |
| 083 | RT Global Illumination (RTGI) | 대체 | L–U · 조합별 | [S](../src/shaders/PhysicalSunsetSky.js)·[SH](../src/render/TrailIrradiance.js)·[I](../src/post/IndirectLightPass.js) | 모든 티어의 하늘 IBL/SH, Ultra 화면 간접색으로 대체한다. RT 가속 구조나 다중 bounce는 없다. |
| 084 | RT Reflections | 대체 Δ | L–U · XR | [RR](../src/materials/RiverReflection.js)·[W](../src/materials/RiverSurface.js)·[S](../src/shaders/PhysicalSunsetSky.js) | 국소 평면 수면에서는 실제 장면을 한 번 더 래스터화한다. 그 외에는 하늘 PMREM·해석식이며 광선 교차 추적은 없다. |
| 085 | RT Shadows | 대체 | L–U · XR | [M](../src/main.js) | 태양 그림자맵. 실제 광선 교차 질의는 없다. |
| 086 | RT Translucency | 대체 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 잎 역광 셰이딩으로 얇은 표면을 표현한다. 투과 광선을 따라가지 않는다. |
| 087 | RT Caustics | 대체 Δ | H/U 평면 | [W](../src/materials/RiverSurface.js) | H/U 실제 얕은 하상에서 두 겹의 해석적 간섭무늬를 더한다. 광선 집중을 계산하지 않는다. |
| 088 | Path Tracing | 제외 | — | [Q](../src/render/QualityProfiles.js) | **성능·구조**. 프레임 간 다중 경로 수렴이 필요한 오프라인/누적 방식은 움직이는 양안 달리기와 충돌한다. |
| 089 | Denoising | 대체 Δ | H/U 평면 | [I](../src/post/IndirectLightPass.js)·[P](../src/post/TiltShiftPostProcess.js) | 저해상도 간접광 버퍼를 깊이-가중 이웃으로 재구성한다. 노이즈가 많은 PT 영상의 다프레임 복원은 아니다. |
| 090 | SVGF / Temporal Denoiser | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **성능·구조**. 저샘플 RT 결과·motion vector·귀속 이력이 없어 RT용 또는 시간축 잡음 제거를 두지 않았다. |
| 091 | NRD-style Denoising | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **성능·구조**. 저샘플 RT 결과·motion vector·귀속 이력이 없어 RT용 또는 시간축 잡음 제거를 두지 않았다. |
| 092 | Importance Sampling | 제외 | — | [S](../src/shaders/PhysicalSunsetSky.js) | **성능·구조**. 하늘 PMREM 사전필터가 있을 뿐 프로젝트 내 PDF 기반 경로/광원 샘플러는 없다. |
| 093 | Blue Noise Sampling | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **성능·구조**. 후처리 해시 난수와 blue-noise 스펙트럼 샘플은 다르다. blue-noise 타일·분포 미사용. |

### Materials & Surfaces (44)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 094 | PBR (Physically Based Rendering) | 적용 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 흙·나무·바위는 MeshStandardMaterial의 base color, roughness, metalness와 표준 microfacet BRDF를 사용한다. |
| 095 | Metallic / Roughness Workflow | 적용 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 흙·나무·바위는 MeshStandardMaterial의 base color, roughness, metalness와 표준 microfacet BRDF를 사용한다. |
| 096 | Albedo / Base Color | 적용 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 흙·나무·바위는 MeshStandardMaterial의 base color, roughness, metalness와 표준 microfacet BRDF를 사용한다. |
| 097 | Normal Maps | 적용 Δ | L–U · XR | [G](../src/materials/GroundTexture.js)·[TS](../src/materials/TrailSurface.js)·[MAT](../src/materials/PBRMaterials.js) | 흙길의 tangent-space normal XY를 동일 높이장의 주기 중앙차분에서 구하고 roughness/height와 함께 저장한다. 지형의 실제 UV 도함수로 tangent frame을 만들며 나무·바위는 별도 기존 normal map을 유지한다. |
| 098 | Detail Normal Maps | 대체 Δ | L–U · XR | [G](../src/materials/GroundTexture.js)·[TS](../src/materials/TrailSurface.js) | 생성 단계에 여러 스케일의 흙 입자·자갈 높이와 작은 표면 경사를 넣어 단일 등록된 normal 필드로 만든다. 별도의 회전 detail-normal 레이어를 합성하던 이전 방식은 제거했다. |
| 099 | Roughness Maps | 적용 Δ | L–U · XR | [G](../src/materials/GroundTexture.js)·[TS](../src/materials/TrailSurface.js) | roughness를 normal XY·height와 동일 위치에 packed하고 동일 샘플 좌표/가중치로 읽는다. 단일 독립 roughness 텍스처를 읽던 방식은 교체했다. |
| 100 | Height Maps | 적용 Δ | L–U · XR | [G](../src/materials/GroundTexture.js)·[TS](../src/materials/TrailSurface.js) | 높이장 데이터를 RG(normal XY)·B(roughness)·A(height)의 RGBA 필드 A에 저장한다. 모든 티어에서 같은 위치의 PBR 속성을 읽고 M 이상 경계, H/U에선 가시 relief 교차 탐색에 재사용한다. |
| 101 | Parallax Occlusion Mapping (POM) | 적용 Δ | H/U 평면 | [TS](../src/materials/TrailSurface.js) | 근거리 비스듬한 시선에서 연속 stochastic height를 5(H)/9(U) 단계 이내로 샘플하여 첫 교차를 보간한다. 최대 relief scale 2.2cm, 거리 4~12m에서 감쇠하고 정면 가까운 시선은 생략한다. |
| 102 | Displacement | 적용 Δ | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[W](../src/materials/RiverSurface.js) | 스플라인으로 지형 정점 높이를 만든다. M+ 물은 정점에 Gerstner 변위를 별도 적용한다. |
| 103 | Tessellation | 대체 | L–U · XR | [T](../src/world/TerrainChunkManager.js) | 처음부터 분할된 격자를 쓰고 길 근처에 정점 열을 모은다. WebGL tessellation 단계는 없다. |
| 104 | Micro-Displacement | 대체 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 미세 자갈 높이는 표면 노멀로만 표현해 작은 삼각형·실루엣 비용을 피한다. |
| 105 | Triplanar Mapping | 적용 Δ | H/U 평면 | [TS](../src/materials/TrailSurface.js) | 급경사 절벽에만 법선 성분의 4제곱 가중치로 ZY·XZ·XY 세 Rock 텍스처 투영을 혼합한다. 흙길의 반타일링은 별도 125/126 방식이다. L/M 절벽은 저가 층리색이다. |
| 106 | Layered Materials | 적용 Δ | L–U · XR | [TS](../src/materials/TrailSurface.js)·[T](../src/world/TerrainChunkManager.js) | 재질을 흙·녹지·절벽 마스크로 혼합한다. RGB는 base color가 아니라 마스크로만 읽는다. |
| 107 | Material Blending | 적용 Δ | L–U · XR | [TS](../src/materials/TrailSurface.js)·[T](../src/world/TerrainChunkManager.js) | 재질을 흙·녹지·절벽 마스크로 혼합한다. RGB는 base color가 아니라 마스크로만 읽는다. |
| 108 | Vertex Color Blending | 적용 Δ | L–U · XR | [TS](../src/materials/TrailSurface.js)·[T](../src/world/TerrainChunkManager.js) | 재질을 흙·녹지·절벽 마스크로 혼합한다. RGB는 base color가 아니라 마스크로만 읽는다. |
| 109 | Height-Based Blending | 적용 Δ | M–U / XR(M) | [TS](../src/materials/TrailSurface.js) | 흙-풀 경계에서 자갈 높이 샘플이 blend coverage를 바꾼다. 단순 고도 기준 착색과 구분한다. |
| 110 | Clear Coat | 적용 Δ | H/U 평면 | [MAT](../src/materials/PBRMaterials.js) | 강가 바위 아랫면의 wetMask에만 얇은 clearcoat 로브를 허용한다. 마른 바위와 L/M에서 코팅을 끈다. |
| 111 | Anisotropy | 제외 | — | [MAT](../src/materials/PBRMaterials.js)·[TEX](../src/materials/PBRTextureFactory.js) | **충돌·장면**. 텍스처의 이방성 필터링은 있지만 방향성 BRDF가 필요한 브러시드 금속·섬유 표면은 없다. |
| 112 | Sheen | 제외 | — | [MAT](../src/materials/PBRMaterials.js) | **충돌·장면**. 바위의 wet sheen은 낮은 roughness다. 별도 천/섬유 sheen lobe는 사용하지 않는다. |
| 113 | Thin-Film Iridescence | 제외 | — | [MAT](../src/materials/PBRMaterials.js) | **충돌·장면**. 박막 간섭 무늬를 보일 비눗막·광물성 박막이 코스에 없다. |
| 114 | Subsurface Scattering (SSS) | 대체 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 얇은 잎의 역광 밝기 근사. 확산 프로파일·두께 적분·화면 공간 SSS 필터는 없다. |
| 115 | Screen-Space Subsurface Scattering | 대체 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 얇은 잎의 역광 밝기 근사. 확산 프로파일·두께 적분·화면 공간 SSS 필터는 없다. |
| 116 | Translucency | 적용 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 기존 잎 카드의 뒷면을 방향별로 가산해 얇은 잎을 표현한다. 새 초원 불투명 수관에는 같은 얇은 면 투과 셰이더를 쓰지 않는다. 체적 굴절·산란까지 뜻하지 않는다. |
| 117 | Two-Sided Foliage Shading | 적용 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 기존 잎 카드·풀의 DoubleSide/양면 역광은 유지. 새 초원 수관은 FrontSide인 닫힌 불투명 메시다. |
| 118 | Transmission | 대체 Δ | L–U · XR | [W](../src/materials/RiverSurface.js) | 굴절 방향·색별 Beer–Lambert 흡수로 가상 하상 색을 투과시킨다. 뒤의 실제 동적 장면은 샘플하지 않는다. |
| 119 | Multi-Scatter Energy Compensation | 적용 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | MeshStandardMaterial의 엔진 내장 IBL 다중 산란 보정을 사용한다. 커스텀 물 셰이더는 해당하지 않는다. |
| 120 | GGX / Microfacet BRDF | 적용 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 흙·나무·바위는 MeshStandardMaterial의 base color, roughness, metalness와 표준 microfacet BRDF를 사용한다. |
| 121 | Detail Textures | 적용 Δ | L–U · XR | [G](../src/materials/GroundTexture.js)·[F](../src/world/FoliageManager.js) | 세립 흙·작은 자갈·마른 잔가지의 재질 세부를 768² 필드에 합성하고, 초원 나무의 불투명 수관에는 반복 가능한 미세 잎 패턴을 쓴다. 별도의 detail-normal 레이어나 3D 낱장 잎은 아니다. |
| 122 | Texture Atlases | 적용 Δ | L–U · 거리별 | [F](../src/world/FoliageManager.js) | 침엽수 3종·새 활엽수 4종 각각에서 두 직교 방향의 색·알파를 한 atlas에 굽는다. 모든 월드 텍스처를 하나의 atlas로 바꾼 것은 아니다. |
| 123 | Trim Sheets | 대체 | L–U · XR | [F](../src/world/FoliageManager.js)·[TEX](../src/materials/PBRTextureFactory.js) | 나무 proxy는 두 투영의 전용 atlas를 사용한다. 구조물 가장자리를 공유 띠 UV로 매핑하는 trim sheet는 없다. |
| 124 | Tileable Textures | 적용 Δ | L–U · XR | [G](../src/materials/GroundTexture.js)·[TEX](../src/materials/PBRTextureFactory.js) | 흙길의 주기 noise·toroidal 자갈/먼지/가지 stamping 및 주기 경사를 같은 768² 좌표에서 만들고 2.4m 타일로 읽는다. 이끼/솔잎/절벽 텍스처도 경계에 걸친 무늬를 반대 변으로 감쌌다. 두 가장자리 픽셀 자체를 같게 만드는 것이 아니라 wrap 연속성을 맞춘다. |
| 125 | Texture Bombing / Anti-Tiling | 적용 Δ | L–U · 조합별 | [G](../src/materials/GroundTexture.js)·[TS](../src/materials/TrailSurface.js) | 원본 텍스처의 이음새 오류를 제거했다. L: 2스케일의 연속 UV domain warp와 1회 샘플. M+: 3개 랜덤 오프셋/연속 weight를 추가해 흙·이끼·솔잎의 반복을 완화한다. 별도 데칼을 뿌리는 texture bombing은 아니다. |
| 126 | Stochastic Texturing | 적용 Δ | M–U / XR(M) | [TS](../src/materials/TrailSurface.js) | 뒤틀린 UV에 삼각 격자를 잡고 세 꼭짓점별 결정적 무작위 offset, 정규화한 4제곱 가중치를 사용한다. 경계에서 사라지는 weight와 미분은 0, 나머지 두 꼭짓점을 공유한다. 흙색·normal·roughness·height의 동일 변환과 textureGrad 미분을 유지하며 소재 평균 기준 분산 감쇠 보정을 한다. L은 연속 warp 한 샘플뿐이다. histogram-preserving 완전 보정 또는 multi-atlas는 아니다. |
| 127 | Decals | 대체 Δ | L–U · XR | [TS](../src/materials/TrailSurface.js) | 보행로의 넓은 마모 띠를 지형 마스크에 그린다. 독립 decal 투영·G-buffer·발자국 mesh는 없다. |
| 128 | Deferred Decals | 대체 Δ | L–U · XR | [TS](../src/materials/TrailSurface.js) | 보행로의 넓은 마모 띠를 지형 마스크에 그린다. 독립 decal 투영·G-buffer·발자국 mesh는 없다. |
| 129 | Mesh Decals | 대체 Δ | L–U · XR | [TS](../src/materials/TrailSurface.js) | 보행로의 넓은 마모 띠를 지형 마스크에 그린다. 독립 decal 투영·G-buffer·발자국 mesh는 없다. |
| 130 | Wear & Tear / Edge Wear | 대체 Δ | L–U · XR | [TS](../src/materials/TrailSurface.js)·[L](../src/world/LandmarksManager.js) | 눌린 보행로 띠와 불규칙한 교량 목재로 마모를 표현한다. 모서리 자동 추출·누적 마모는 없다. |
| 131 | Weathering | 적용 Δ | L–U · XR | [TEX](../src/materials/PBRTextureFactory.js)·[TS](../src/materials/TrailSurface.js)·[MAT](../src/materials/PBRMaterials.js) | 솔잎 낙엽과 이끼 무늬를 위치별 Spruce 가중치로 혼합하고 돌 높이방향 층리/습기와 길 얼룩을 분리한다. |
| 132 | Grime / Dirt Masks | 적용 Δ | L–U · XR | [TEX](../src/materials/PBRTextureFactory.js)·[TS](../src/materials/TrailSurface.js)·[MAT](../src/materials/PBRMaterials.js) | 솔잎 낙엽과 이끼 무늬를 위치별 Spruce 가중치로 혼합하고 돌 높이방향 층리/습기와 길 얼룩을 분리한다. |
| 133 | Curvature Maps | 제외 | — | [MAT](../src/materials/PBRMaterials.js) | **성능·구조**. 표면 곡률을 굽거나 샘플하지 않는다. 법선 방향·노이즈 마스크를 쓰는 야외 소재. |
| 134 | Wetness / Rain Puddles | 적용 Δ | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 물가 바이옴과 돌의 국소 높이를 사용해 낮은 면만 젖게 한다. H/U에 clearcoat, 별도 빗물 웅덩이는 없다. |
| 135 | Snow Accumulation | 제외 | — | [MAT](../src/materials/PBRMaterials.js) | **충돌·장면**. 현재 여섯 코스에 쌓이는 눈이나 적설 상태가 없다. |
| 136 | Moss / Age Layers | 적용 Δ | L–U · XR | [TEX](../src/materials/PBRTextureFactory.js)·[TS](../src/materials/TrailSurface.js)·[MAT](../src/materials/PBRMaterials.js) | 솔잎 낙엽과 이끼 무늬를 위치별 Spruce 가중치로 혼합하고 돌 높이방향 층리/습기와 길 얼룩을 분리한다. |
| 137 | Procedural Materials | 적용 Δ | L–U · XR | [G](../src/materials/GroundTexture.js)·[TEX](../src/materials/PBRTextureFactory.js)·[MAT](../src/materials/PBRMaterials.js) | 외부 자산 대신 동일 주기 높이장의 색과 packed 물성, Canvas 기반 표면 입력을 절차 생성한다. 셰이더는 연속 warp/티어별 stochastic 재조합으로 재질을 읽는다. |

### Geometry & Detail (27)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 138 | Level of Detail (LOD) | 적용 Δ | L–U · 거리별 | [T](../src/world/TerrainChunkManager.js)·[F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js) | 지형 인덱스 stride 1/2/4, 수목 full/proxy, 잔디·소품 개수/거리 LOD. 초원 활엽수는 L/M/H/U 각각 수관 224/448/960/960삼각형이며 전환 대역 시작 31/48/78/110m(청크 볼륨까지 거리), 폭 28m. |
| 139 | HLOD (Hierarchical LOD) | 대체 Δ | L–U · 거리별 | [F](../src/world/FoliageManager.js)·[T](../src/world/TerrainChunkManager.js)·[V](../src/world/VistaRidgeLayer.js) | 청크·수종 배치 단위로 고비용 인스턴스 비율을 낮추고 원경을 링으로 대체한다. 합친 전용 HLOD 트리 빌드는 없다. |
| 140 | Virtual Geometry (Nanite-style) | 제외 | — | [Q](../src/render/QualityProfiles.js) | **플랫폼**. 가상 지오메트리 페이지·클러스터 스트리밍 엔진이 없다. 절차 경로의 청크를 재활용한다. |
| 141 | Meshlets / Cluster Culling | 대체 Δ | L–U · 거리별 | [T](../src/world/TerrainChunkManager.js)·[F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js) | 청크·종류별 bounding sphere로 CPU가 절두체를 거른다. GPU meshlet 단위 가시성·간접 draw는 없다. |
| 142 | GPU-Driven Rendering | 대체 | L–U · XR | [F](../src/world/FoliageManager.js)·[AP](../src/shaders/AtmosphereParticles.js) | 인스턴스 변환·입자 운동은 GPU가 처리하지만 culling·draw 제출 주도권은 CPU에 있다. |
| 143 | Indirect Draw | 제외 | — | [Q](../src/render/QualityProfiles.js) | **플랫폼**. 현재 WebGL 경로에 GPU가 작성한 indirect draw argument 소비 단계가 없다. |
| 144 | Instancing | 적용 | L–U · XR | [F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js) | 동일 수종·풀·바위의 변형을 InstancedMesh로 묶는다. |
| 145 | Hierarchical Instanced Meshes | 대체 Δ | L–U · 거리별 | [F](../src/world/FoliageManager.js)·[T](../src/world/TerrainChunkManager.js) | 청크/수종 볼륨 아래 인스턴스를 모은다. 개별 인스턴스를 계층 트리로 순회하는 HISM은 아니다. |
| 146 | Impostors | 적용 Δ | L–U · 거리별 | [F](../src/world/FoliageManager.js) | 침엽수 3종·활엽수 4종의 생성된 실제 줄기/수관 형상을 두 직교 방향으로 래스터화한 색·알파를 고정 교차 카드에 사용한다. |
| 147 | Octahedral Impostors | 대체 Δ | L–U · 거리별 | [F](../src/world/FoliageManager.js) | 원본 나무의 2축 교차 카드다. 구면을 octahedral atlas로 나눠 시점별 프레임을 블렌딩하지 않는다. |
| 148 | Billboards | 적용 | L–U · XR | [AP](../src/shaders/AtmosphereParticles.js) | THREE.Points 입자가 카메라를 향한 point sprite로 보인다. 모든 나뭇잎 카드를 billboard로 세지는 않았다. |
| 149 | Mesh Simplification | 적용 Δ | L–U · 거리별 | [T](../src/world/TerrainChunkManager.js)·[F](../src/world/FoliageManager.js) | 지형의 행 인덱스와 활엽수 수관 인덱스의 stride를 줄이고, 먼 나무는 저면수 카드로 대체한다. 일반 자동 decimation은 아니다. |
| 150 | Bevel / Chamfer Edges | 제외 | — | [L](../src/world/LandmarksManager.js) | **성능·구조**. 목재 등은 곧은 모서리의 기본 지오메트리다. 전체 메시용 bevel 단계는 없다. |
| 151 | Weighted Normals | 대체 Δ | L–U · XR | [F](../src/world/FoliageManager.js) | 침엽 수관의 구형 proxy normal 보간, 활엽 수관의 UV seam 중복 정점 법선 평균을 사용한다. 면적/각도 가중치를 제어한 별도 weighted-normal 알고리즘은 아니다. |
| 152 | Smoothing Groups | 대체 | L–U · XR | [F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js) | 메시별 공유 정점과 비인덱스 평면을 사용한다. DCC의 smoothing group ID는 저장하지 않는다. |
| 153 | Silhouette Detail | 적용 Δ | L–U · XR | [F](../src/world/FoliageManager.js)·[V](../src/world/VistaRidgeLayer.js)·[L](../src/world/LandmarksManager.js) | 활엽수 4종은 겹치는 방사형 ellipsoid에서 한 개의 닫힌 연결 수관을 구성하고, trunk 중심선에서 갈라져 수관 안에 닿는 가지·하위 가지를 둔다. 다른 침엽수 윤곽·암석 파단면·원경 능선도 기하로 표현한다. |
| 154 | Kitbashing | 적용 | L–U · XR | [L](../src/world/LandmarksManager.js)·[F](../src/world/FoliageManager.js) | 공용 몸통·가지·판자·난간으로 여러 수종·교량·소품을 조립한다. |
| 155 | Modular Assets | 적용 | L–U · XR | [L](../src/world/LandmarksManager.js)·[F](../src/world/FoliageManager.js) | 공용 몸통·가지·판자·난간으로 여러 수종·교량·소품을 조립한다. |
| 156 | Frustum Culling | 적용 Δ | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js) | 재활용 시 지형/수면/인스턴스 경계를 다시 계산하고 Three의 카메라·그림자 절두체 제거를 사용한다. 하늘/원경은 별도. |
| 157 | Occlusion Culling | 제외 | — | [T](../src/world/TerrainChunkManager.js)·[F](../src/world/FoliageManager.js) | **성능·구조**. 렌더 타깃 깊이 피라미드/가시성 질의를 따로 만들지 않는다. CPU에서 절두체로 거른 뒤 가림은 GPU depth test에 맡긴다. |
| 158 | Hi-Z Occlusion | 제외 | — | [T](../src/world/TerrainChunkManager.js)·[F](../src/world/FoliageManager.js) | **성능·구조**. 렌더 타깃 깊이 피라미드/가시성 질의를 따로 만들지 않는다. CPU에서 절두체로 거른 뒤 가림은 GPU depth test에 맡긴다. |
| 159 | Distance Culling | 적용 Δ | L–U · 거리별 | [T](../src/world/TerrainChunkManager.js)·[F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js) | 범위 밖 청크를 반환하며 작은 소품과 땅피복은 청크 안에서도 거리별로 줄인다. 목교 등 주요 표식은 유지한다. |
| 160 | Streaming | 적용 | L–U · XR | [T](../src/world/TerrainChunkManager.js) | 플레이어 앞뒤 범위 밖 청크를 숨겨 pool로 반환하고 필요한 청크만 생성한다. |
| 161 | Virtual Texturing | 제외 | — | [TEX](../src/materials/PBRTextureFactory.js) | **성능·구조**. 사용 중인 작은 공용 텍스처에는 페이지 테이블·타일 캐시·runtime VT가 없다. |
| 162 | Runtime Virtual Texturing | 제외 | — | [TEX](../src/materials/PBRTextureFactory.js) | **성능·구조**. 사용 중인 작은 공용 텍스처에는 페이지 테이블·타일 캐시·runtime VT가 없다. |
| 163 | Mipmapping | 적용 | L–U · XR | [TEX](../src/materials/PBRTextureFactory.js) | 표준 CanvasTexture와 축소 필터가 정적 픽셀 입력의 mip 피라미드를 사용한다. |
| 164 | Texture Streaming | 제외 | — | [TEX](../src/materials/PBRTextureFactory.js) | **성능·구조**. 기본 재질 텍스처는 처음부터 생성해 상주한다. 거리별 mip 파일을 요청하는 스트리머는 없다. |

### Atmosphere & Sky (20)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 165 | Physical Sky Atmosphere | 적용 Δ | L–U · XR | [S](../src/shaders/PhysicalSunsetSky.js) | 유한 대기 공기질량 근사, 파장별 소광·태양 투과율과 위상함수를 하늘 바탕색에 보탠다. 행성 곡률 LUT·다중 산란 모델은 아니다. |
| 166 | Rayleigh Scattering | 적용 Δ | L–U · XR | [S](../src/shaders/PhysicalSunsetSky.js) | 방향별 공기질량과 RGB 분자 산란 계수에 (1+cos²θ) 위상값을 곱해 단일 산란을 근사한다. |
| 167 | Mie Scattering | 적용 Δ | L–U · XR | [S](../src/shaders/PhysicalSunsetSky.js) | 에어로졸 성분에 g=0.77인 전방 산란 위상 근사를 사용한다. 수치적 Mie 해석 전체가 아니다. |
| 168 | Aerial Perspective | 적용 Δ | L–U · XR | [V](../src/world/VistaRidgeLayer.js)·[M](../src/main.js)·[P](../src/post/TiltShiftPostProcess.js) | 산 능선에 시점–면 사이 공기층을 적용하고, 평면 후처리는 깊이에 따라 공기색을 추가한다. Low/XR도 원경 haze는 남는다. |
| 169 | Height Fog | 적용 Δ | L–U · XR | [V](../src/world/VistaRidgeLayer.js) | 근·원경 능선에 한해 세로 방향으로 감소하는 밀도를 시점부터 표면까지 적분한다. 전체 월드 메시의 안개는 별도 FogExp2이다. |
| 170 | Exponential Height Fog | 적용 Δ | L–U · XR | [V](../src/world/VistaRidgeLayer.js) | 근·원경 능선에 한해 세로 방향으로 감소하는 밀도를 시점부터 표면까지 적분한다. 전체 월드 메시의 안개는 별도 FogExp2이다. |
| 171 | Volumetric Fog | 대체 Δ | L–U · 조합별 | [V](../src/world/VistaRidgeLayer.js)·[P](../src/post/TiltShiftPostProcess.js)·[XR](../src/xr/XRAtmosphereParity.js) | 원경의 해석적 밀도 적분과 (M+ 평면) 빛줄기 또는 XR 리본으로 대신한다. froxel 격자·전경 밀도 볼륨은 없다. |
| 172 | Froxel Fog | 대체 Δ | L–U · 조합별 | [V](../src/world/VistaRidgeLayer.js)·[P](../src/post/TiltShiftPostProcess.js)·[XR](../src/xr/XRAtmosphereParity.js) | 원경의 해석적 밀도 적분과 (M+ 평면) 빛줄기 또는 XR 리본으로 대신한다. froxel 격자·전경 밀도 볼륨은 없다. |
| 173 | God Rays / Light Shafts | 적용 Δ | M–U 평면 / XR | [SF](../src/post/ShaftVisibilityPass.js)·[P](../src/post/TiltShiftPostProcess.js)·[XR](../src/xr/XRAtmosphereParity.js) | 평면은 1/10 해상도 하늘 분수 커버리지(4×4 샘플), 1/4 해상도 광선 필드(16/24/32단계)로 샤프트를 계산한다. XR은 월드의 반투명 리본을 유지한다. |
| 174 | Crepuscular Rays | 적용 Δ | M–U 평면 / XR | [SF](../src/post/ShaftVisibilityPass.js)·[P](../src/post/TiltShiftPostProcess.js)·[XR](../src/xr/XRAtmosphereParity.js) | 샤프트 필터에서 선형 커버리지를 세 방향으로 모아 콘의 단면과 쇠퇴 가중치를 적분하고 선형 보간한다. 실제 월드 체적에 그림자를 적분하는 것은 아니다. |
| 175 | Volumetric Clouds | 적용 Δ | U 평면 | [S](../src/shaders/PhysicalSunsetSky.js) | 6단계 전진 누적으로 두께 있는 구름 층의 밀도·투과율을 적분하고 태양 방향의 국소 밀도를 샘플한다. M/H는 2D 구름, L은 맑은 하늘. |
| 176 | Cloud Shadows | 적용 Δ | U 평면 | [CF](../src/materials/CloudField.js)·[TS](../src/materials/TrailSurface.js)·[S](../src/shaders/PhysicalSunsetSky.js) | 하늘과 같은 밀도장을 지형 정점에서 태양 방향으로 두 번 샘플해 directDiffuse/directSpecular를 감쇠한다. 수신 대상은 지형이며 페이서·수목·바위에는 투사하지 않는다. |
| 177 | Sky Dome | 적용 | L–U · XR | [S](../src/shaders/PhysicalSunsetSky.js) | 카메라를 따라가는 뒤집힌 구면에 하늘·태양·구름을 그린다. |
| 178 | Star Field / Night Sky | 제외 | — | [S](../src/shaders/PhysicalSunsetSky.js) | **충돌·장면**. 낮·석양의 코스다. 별/달을 보일 야간 상태가 없다. |
| 179 | Moonlight | 제외 | — | [S](../src/shaders/PhysicalSunsetSky.js) | **충돌·장면**. 낮·석양의 코스다. 별/달을 보일 야간 상태가 없다. |
| 180 | Weather System | 대체 | L–U · XR | [U](../src/shaders/SharedUniforms.js) | 바이옴별 안개와 시간에 따른 돌풍은 있지만 강수·기상 상태 전이는 없다. |
| 181 | Rain / Snow Particles | 제외 | — | [AP](../src/shaders/AtmosphereParticles.js) | **충돌·장면**. 꽃씨/먼지만 있는 맑은 코스. 비·눈 생성기와 축적 상태가 없다. |
| 182 | Wind System | 적용 | L–U · XR | [U](../src/shaders/SharedUniforms.js)·[AP](../src/shaders/AtmosphereParticles.js) | 같은 바람 세기·방향으로 식생과 꽃씨가 움직이고 안개 농도는 바이옴별로 변한다. |
| 183 | Dust / Haze | 적용 | L–U · XR | [U](../src/shaders/SharedUniforms.js)·[AP](../src/shaders/AtmosphereParticles.js) | 같은 바람 세기·방향으로 식생과 꽃씨가 움직이고 안개 농도는 바이옴별로 변한다. |
| 184 | Heat Shimmer | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **충돌·장면**. 열원·열기 구간이 없다. 양안에서 어긋나는 굴절 왜곡을 더하지 않는다. |

### Water (12)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 185 | FFT Ocean | 제외 | — | [W](../src/materials/RiverSurface.js) | **충돌·장면**. 좁은 개울·협곡 수면이다. 먼 대양의 주파수 격자와 FFT 연산이 필요하지 않다. |
| 186 | Gerstner Waves | 적용 Δ | M–U / XR(M) | [W](../src/materials/RiverSurface.js) | M 이상은 Gerstner 정점 변위를 쓰며 H/U에 두 번째 물결을 더한다. 실제 변위한 위치의 화면 미분에서 기하 법선을 구한다. 대양 FFT는 아니다. |
| 187 | Water Caustics | 적용 Δ | H/U 평면 | [W](../src/materials/RiverSurface.js) | H/U에 실제 수심이 얕고 54m 이내인 하상에서 해석적 caustic 두 층을 더한다. 실제 굴절 광선 집광은 아니다. |
| 188 | Underwater Fog | 제외 | — | [T](../src/world/TerrainChunkManager.js)·[W](../src/materials/RiverSurface.js) | **충돌·장면**. 주행 시점이 물에 잠기는 구간과 수중 볼륨이 없다. |
| 189 | Refraction | 적용 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[T](../src/world/TerrainChunkManager.js) | 물 굴절률 1.333으로 굴절 방향·지형에서 얻은 수심을 사용해 절차 하상을 조회한다. 실제 장면색·Z 버퍼 샘플 방식은 아니다. |
| 190 | Foam | 적용 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[T](../src/world/TerrainChunkManager.js) | 지형에서 얻은 수심이 얕은 둑(약 .018~.35m) 및 흐르는 노이즈로 거품과 여울을 합성한다. |
| 191 | Shoreline Waves | 대체 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[T](../src/world/TerrainChunkManager.js) | 실제 지형에서 얻은 signed depth로 강둑의 거품 띠와 잔물결을 표현한다. 해변 쇄파는 없다. |
| 192 | Flow Maps | 적용 Δ | L–U · XR | [W](../src/materials/RiverSurface.js) | 모든 티어가 반복 가능한 64×64 RG 방향·속도장과 두 위상 blend로 흐름을 조절한다. M 이상 추가 세부층, U 한 층 추가. |
| 193 | Depth-Based Water Color | 적용 Δ | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[W](../src/materials/RiverSurface.js) | 수면 횡단 12구간에서 실제 스트리밍 지형 정점의 같은 행 내 높이를 선형 보간해 waterY–bedY를 저장한다. signed depth에 따라 건조면을 버리고 파장별 흡수를 계산한다. scene depth나 실제 하상의 전 해상도 색을 조회하지 않는다. |
| 194 | Water Reflections | 적용 Δ | L–U · XR | [W](../src/materials/RiverSurface.js)·[RR](../src/materials/RiverReflection.js) | 전 티어에 시선각·파형·하늘 반사. H/U에는 PMREM과 가까운 수평 강 표면에 조건부 장면 planar 반사가 추가된다. 낮은 티어/XR/고지대 협곡에서는 해석 반사로 복귀한다. |
| 195 | Wet Surfaces | 적용 Δ | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 강가 암석의 아래쪽만 젖은 색/roughness로 구분하고 H/U에서 얇은 코팅을 추가한다. |
| 196 | Ripples | 적용 Δ | L–U · XR | [W](../src/materials/RiverSurface.js) | 128×128 seamless slope와 고도 mipmap, 64×64 flow map의 두 위상을 모든 티어에서 쓴다. M/H/U 파형과 U 세부층을 더한다. |

### Foliage & Nature (16)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 197 | Foliage Wind Animation | 적용 Δ | L–U · XR | [MAT](../src/materials/PBRMaterials.js)·[U](../src/shaders/SharedUniforms.js) | 잎 카드·풀끝에는 기존 위치/시간/뿌리 가중치 wind를 적용한다. 새로운 초원 불투명 수관은 별도 정적 PBR이며 기존 잎 카드 deformation을 적용하지 않는다. |
| 198 | Vertex Wind | 적용 | L–U · XR | [MAT](../src/materials/PBRMaterials.js)·[U](../src/shaders/SharedUniforms.js) | 위치·시간·뿌리 가중치로 잎과 풀끝의 정점을 흔든다. |
| 199 | Pivot Painter | 대체 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | UV 높이/정점 높이로 뿌리를 잡는다. 부위별 pivot·계층 텍스처는 없다. |
| 200 | Grass Instancing | 적용 | L–U · XR | [F](../src/world/FoliageManager.js) | 풀 다발을 여러 위치에 InstancedMesh로 배치한다. |
| 201 | Grass Interaction | 적용 Δ | M–U / XR(M) | [MAT](../src/materials/PBRMaterials.js) | 플레이어 0.85m 이내의 풀·고사리·낮은 덤불이 바깥으로 휜다. 위치 기반 가역 변위로, 발자국 상태를 저장하지 않는다. |
| 202 | Tree Impostors | 적용 Δ | L–U · 거리별 | [F](../src/world/FoliageManager.js) | 현재 7가지 수종의 실제 형상에서 각각 두 방향의 atlas를 구워 고정 교차판으로 전환한다. 가까운 prefix와 먼 suffix의 인스턴스를 상보적인 개수로 나누므로 중복이 없다. |
| 203 | Foliage Translucency | 적용 Δ | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 기존 잎 카드의 태양·시선각 역광을 유지한다. 초원 새 활엽수 수관은 이 카드용 translucency 대신 불투명 PBR 표면이며 실제 낱장 잎의 산란은 아니다. |
| 204 | Leaf Backlighting | 적용 Δ | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 기존 잎 카드의 태양·시선각 역광을 유지한다. 초원 새 활엽수 수관은 이 카드용 translucency 대신 불투명 PBR 표면이며 실제 낱장 잎의 산란은 아니다. |
| 205 | Alpha-to-Coverage | 적용 Δ | 직접·MSAA 확인 시 | [MAT](../src/materials/PBRMaterials.js) | 직접 렌더에서 실제 canvas/XR layer AA가 확인된 경우에만 기존 식생 카드 alphaToCoverage. 초원 활엽수의 근거리 불투명 수관은 해당하지 않고, 단일 샘플 HDR은 alphaTest를 쓴다. |
| 206 | Dithered LOD Transition | 대체 Δ | L–U · 거리별 | [F](../src/world/FoliageManager.js) | 수종별 거리 28m 대역에서 고정 개체 단위로 나무의 일부씩 full에서 proxy로 전환한다. 픽셀별 dither crossfade는 아니다. |
| 207 | Procedural Scattering | 적용 Δ | L–U · XR | [F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js)·[T](../src/world/TerrainChunkManager.js) | 청크 시드·바이옴 규칙에 따라 수목·잔디·바위·잔해를 배치한다. 초원 활엽수는 서로 다른 네 원형의 결정적 instance 할당을 사용한다. |
| 208 | Biome Rules | 적용 Δ | L–U · XR | [F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js)·[T](../src/world/TerrainChunkManager.js) | 청크별 바이옴에 따른 수종·잔디 등의 분포를 사용한다. 초원 활엽수는 4종으로 다양화하며 다른 바이옴의 수종을 무조건 치환하지 않는다. |
| 209 | Ground Cover | 적용 | L–U · XR | [F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js)·[T](../src/world/TerrainChunkManager.js) | 청크 시드·거리·바이옴에 맞춰 수목·잔디·바위·잔해를 배치한다. |
| 210 | Rocks & Debris Scattering | 적용 | L–U · XR | [F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js)·[T](../src/world/TerrainChunkManager.js) | 청크 시드·거리·바이옴에 맞춰 수목·잔디·바위·잔해를 배치한다. |
| 211 | Terrain Blending | 적용 Δ | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[TS](../src/materials/TrailSurface.js) | 지형의 흙·녹지·노출 암석 mask와 local Spruce 계수를 구하고 건조 코스 경계에 turf 억제, 숲에는 솔잎·이끼 표면을 혼합한다. |
| 212 | Landscape Layers | 적용 Δ | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[TS](../src/materials/TrailSurface.js) | 지형의 흙·녹지·노출 암석 mask와 local Spruce 계수를 구하고 건조 코스 경계에 turf 억제, 숲에는 솔잎·이끼 표면을 혼합한다. |

### Post-Processing & Camera (27)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 213 | HDR Rendering | 적용 Δ | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 평면 후처리 경로에서 half-float 색 버퍼를 쓰고 톤매핑한 뒤 화면에 표시한다. HDR 모니터 출력과 다르다. |
| 214 | Tone Mapping | 적용 Δ | L–U · XR | [M](../src/main.js)·[P](../src/post/TiltShiftPostProcess.js) | 직접 경로는 ACES 계열, HDR 합성은 ACES/AgX 중 하나를 선택한다. 프로젝트 전체가 ACES 색 관리 체계인 것은 아니다. |
| 215 | ACES | 적용 Δ | L–U · XR | [M](../src/main.js)·[P](../src/post/TiltShiftPostProcess.js) | 직접 경로는 ACES 계열, HDR 합성은 ACES/AgX 중 하나를 선택한다. 프로젝트 전체가 ACES 색 관리 체계인 것은 아니다. |
| 216 | Filmic Tone Curve | 적용 Δ | L–U · XR | [M](../src/main.js)·[P](../src/post/TiltShiftPostProcess.js) | 직접 경로는 ACES 계열, HDR 합성은 ACES/AgX 중 하나를 선택한다. 프로젝트 전체가 ACES 색 관리 체계인 것은 아니다. |
| 217 | AgX | 적용 Δ | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | Med/High/Ultra 데스크톱에서 AgX를 ACES 대신 선택한다. 한 프레임에 두 곡선을 중복하지 않는다. |
| 218 | Color Grading | 적용 Δ | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 필믹 커브 뒤 명도·채도·대비를 조정한다. |
| 219 | LUTs | 대체 | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 셰이더 내 컬러 커브를 쓴다. 외부 3D LUT 샘플은 없다. |
| 220 | Auto-Exposure / Eye Adaptation | 적용 Δ | H/U 평면 | [I](../src/post/IndirectLightPass.js)·[P](../src/post/TiltShiftPostProcess.js) | HDR 화면 중앙 4×4의 로그 휘도를 모아 시간축으로 적응한다. 보정폭 ±0.45 EV, 직접/XR은 고정 노출. |
| 221 | EV100 Exposure | 대체 Δ | H/U 평면 | [I](../src/post/IndirectLightPass.js)·[P](../src/post/TiltShiftPostProcess.js) | 실제 휘도에서 상대 EV 보정값을 만든다. 카메라 ISO·조리개·셔터의 EV100 절대 캘리브레이션이 아니다. |
| 222 | Local Exposure | 대체 | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 하늘과 지면의 노출을 달리한다. 다중 스케일 국소 휘도 복원은 아니다. |
| 223 | Bloom | 적용 | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 밝은 픽셀을 이웃에서 샘플하고 실루엣을 보호하며 합성한다. |
| 224 | Lens Flare | 대체 | L–U · XR | [S](../src/shaders/PhysicalSunsetSky.js) | 태양 주변 하늘 글로우를 쓴다. 렌즈 내부 반사 ghost는 없다. |
| 225 | Anamorphic Flare | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **충돌·장면**. 강한 가로 streak는 XR·세로 모바일의 달리기 시인성을 떨어뜨린다. |
| 226 | Depth of Field (DoF) | 적용 Δ | H/U 평면¹ | [P](../src/post/TiltShiftPostProcess.js) | 깊이와 화면 위치에서 흐림 반경을 구해 디스크 분포로 색을 모은다. 양안 경로는 제외. |
| 227 | Bokeh | 적용 Δ | H/U 평면¹ | [P](../src/post/TiltShiftPostProcess.js) | 깊이와 화면 위치에서 흐림 반경을 구해 디스크 분포로 색을 모은다. 양안 경로는 제외. |
| 228 | Motion Blur | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **충돌·장면**. 움직이는 양안 영상과 발밑 길을 또렷하게 유지한다. 속도 버퍼·방사 색분리는 없다. |
| 229 | Per-Object Motion Blur | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **충돌·장면**. 움직이는 양안 영상과 발밑 길을 또렷하게 유지한다. 속도 버퍼·방사 색분리는 없다. |
| 230 | Chromatic Aberration | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **충돌·장면**. 움직이는 양안 영상과 발밑 길을 또렷하게 유지한다. 속도 버퍼·방사 색분리는 없다. |
| 231 | Vignette | 적용 Δ | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 후처리에서 가장자리를 약하게 감광한다. 직접 렌더/양안은 제외. |
| 232 | Film Grain | 적용 Δ | U 평면¹ | [P](../src/post/TiltShiftPostProcess.js) | Ultra 평면의 grain 진폭을 제한한다. Calm 모드에서는 시간에 따라 바뀌는 입자를 끈다. |
| 233 | Lens Distortion | 제외 | — | [M](../src/main.js) | **플랫폼**. 웹앱에서 수동 왜곡을 중첩하지 않는다. HMD 광학 보정은 XR compositor 몫이다. |
| 234 | Sharpening | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **충돌·장면**. 실루엣 AA 뒤에서 이득을 되올리면 반짝이는 경계·halo가 생길 수 있어 별도 sharpening kernel을 쓰지 않는다. |
| 235 | Physical Camera (Aperture, Shutter, ISO) | 대체 | L–U · XR | [M](../src/main.js)·[P](../src/post/TiltShiftPostProcess.js) | PerspectiveCamera와 화면 공간 CoC를 사용한다. 셔터·조리개·ISO 물리 조합은 없다. |
| 236 | Cine Camera | 대체 | L–U · XR | [M](../src/main.js) | 고정 수직 FOV의 원근 카메라로 오프닝을 연출한다. 실제 촬영 센서·렌즈 킷을 고르는 시스템은 없다. |
| 237 | Focal Length / Sensor Size | 대체 | L–U · XR | [M](../src/main.js) | 고정 수직 FOV의 원근 카메라로 오프닝을 연출한다. 실제 촬영 센서·렌즈 킷을 고르는 시스템은 없다. |
| 238 | Camera Shake | 제외 | — | [C](../src/xr/LocomotionController.js) | **충돌·장면**. 사용자의 HMD 자체 움직임만 허용한다. 인위적인 카메라 흔들림은 VR 불편을 유발할 수 있다. |
| 239 | White Balance | 대체 | L–U · XR | [M](../src/main.js)·[P](../src/post/TiltShiftPostProcess.js) | 바이옴별 광색·톤 커브를 조정한다. 광원 추정/색순응 변환 기반 WB는 아니다. |

### Anti-Aliasing & Upscaling (13)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 240 | TAA (Temporal Anti-Aliasing) | 대체 Δ | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 공간 AA로 대체한다. temporal history·velocity·유효성 검사는 없다. |
| 241 | TSR (Temporal Super Resolution) | 대체 Δ | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 공간 AA로 대체한다. temporal history·velocity·유효성 검사는 없다. |
| 242 | DLSS | 제외 | — | [Q](../src/render/QualityProfiles.js) | **플랫폼**. 벤더의 네이티브 신경망 업스케일 SDK를 이 WebGL 경로에서 호출하지 않는다. |
| 243 | FSR | 대체 Δ | L–U 평면 | [Q](../src/render/QualityProfiles.js) | 내부 해상도 조절과 일반 화면 샘플링이다. FSR(EASU/RCAS나 temporal upscaler)은 아니다. |
| 244 | XeSS | 제외 | — | [Q](../src/render/QualityProfiles.js) | **플랫폼**. 벤더의 네이티브 신경망 업스케일 SDK를 이 WebGL 경로에서 호출하지 않는다. |
| 245 | MSAA | 적용 Δ | 직접 L / XR² | [M](../src/main.js) | 기본 WebGL framebuffer에 MSAA를 요청한다. 후처리 오프스크린 RT는 별도이며 실제 sample 수는 구현 의존. |
| 246 | FXAA | 적용 Δ | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 이웃 휘도로 경계 방향을 추정하고 깊이 경계도 완화한다. |
| 247 | SMAA | 대체 | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 공간 FXAA 계열을 쓴다. SMAA의 별도 edge/weight 텍스처 단계는 없다. |
| 248 | Temporal Reprojection | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **성능·구조**. 프레임 사이 샘플 재투영이 없다. XR compositor 자체의 시간 보정은 앱 기능으로 세지 않는다. |
| 249 | Jitter | 제외 | — | [SF](../src/post/ShaftVisibilityPass.js) | **충돌·화질**. 512 화면 격자 해시가 희소 이진 깊이 샘플과 만나 모아레를 만들어 제거했다. 대신 분수 커버리지의 고정 중점·콘 적분을 쓴다. 카메라 투영 jitter와 시간축 누적 또한 하지 않는다. |
| 250 | Motion Vectors | 제외 | — | [P](../src/post/TiltShiftPostProcess.js) | **성능·구조**. 이전 모델/뷰 투영 좌표를 G-buffer에 저장하지 않는다. 시간 AA와 속도 블러가 없어 미사용. |
| 251 | Dynamic Resolution | 적용 Δ | L–U 평면 | [Q](../src/render/QualityProfiles.js)·[M](../src/main.js) | 데스크톱 64-프레임 창의 p90과 선택적 GPU 시간을 보고 DPR 배율을 낮추거나 회복한다. XR은 세션 중 동적 변경 안 함. |
| 252 | Frame Generation | 제외 | — | [Q](../src/render/QualityProfiles.js) | **성능·구조**. 중간 영상을 만들어 표시하지 않는다. 앱 프레임과 XR compositor 프레임을 혼동하지 않는다. |

### Animation & Characters (24)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 253 | Skeletal Animation | 적용 | L–U · XR | [CH](../src/entities/PacerCharacter.js) | GLB의 스킨·본에 AnimationMixer로 달리기 클립을 적용한다. |
| 254 | Control Rig | 대체 | L–U · XR | [CH](../src/entities/PacerCharacter.js) | 이름으로 상체 본을 찾아 손짓을 덧댄다. DCC 컨트롤 리그 런타임은 없다. |
| 255 | IK (Inverse Kinematics) | 제외 | — | [CH](../src/entities/PacerCharacter.js) | **성능·구조**. 끝점 목표를 풀어 관절을 역산하는 solver가 없다. 직접 본 회전을 쓴다. |
| 256 | Full-Body IK | 제외 | — | [CH](../src/entities/PacerCharacter.js) | **성능·구조**. 끝점 목표를 풀어 관절을 역산하는 solver가 없다. 직접 본 회전을 쓴다. |
| 257 | Foot IK / Foot Placement | 대체 | L–U · XR | [AI](../src/entities/PacerAI.js)·[CH](../src/entities/PacerCharacter.js) | 경로·지형 높이에 루트를 두고 idle로 이행한다. 좌우 발별 접지 IK는 아니다. |
| 258 | Motion Matching | 제외 | — | [CH](../src/entities/PacerCharacter.js) | **충돌·장면**. 기본 러너는 소수 클립과 절차 손짓만 가진다. 검색할 포즈 데이터베이스가 없다. |
| 259 | Animation Blending | 적용 | L–U · XR | [AI](../src/entities/PacerAI.js)·[CH](../src/entities/PacerCharacter.js) | waveBlend로 running pose·bind pose 또는 업로드 모델의 idle을 보간한다. |
| 260 | Blend Spaces | 대체 | L–U · XR | [CH](../src/entities/PacerCharacter.js) | 속도별 재생률과 대기/달리기 가중치. 클립을 2D 파라미터 공간에서 고르는 blend space는 아니다. |
| 261 | State Machines | 적용 | L–U · XR | [AI](../src/entities/PacerAI.js) | INTRO_PASS → DISTANT_RUN ↔ BECKON 상태에서 거리·속도로 전이한다. |
| 262 | Root Motion | 대체 | L–U · XR | [AI](../src/entities/PacerAI.js)·[CH](../src/entities/PacerCharacter.js) | 인플레이스 클립을 재생하고 스플라인 좌표가 캐릭터를 움직인다. clip root displacement는 추출하지 않는다. |
| 263 | Motion Warping | 대체 | L–U · XR | [CH](../src/entities/PacerCharacter.js)·[AI](../src/entities/PacerAI.js) | 커브·경사에 맞춰 몸을 기울이고 속도에 맞게 클립 재생률을 조정한다. 목표 발궤적에 맞춘 워핑은 아니다. |
| 264 | Procedural Animation | 적용 | L–U · XR | [CH](../src/entities/PacerCharacter.js) | 기존 달리기/서기 포즈에 상체·손·목의 절차적 델타 회전을 더한다. |
| 265 | Additive Animation | 적용 | L–U · XR | [CH](../src/entities/PacerCharacter.js) | 기존 달리기/서기 포즈에 상체·손·목의 절차적 델타 회전을 더한다. |
| 266 | Ragdoll | 제외 | — | [CH](../src/entities/PacerCharacter.js) | **충돌·장면**. 일반 달리기와 유도 제스처뿐이다. 관절에 강체 제약·힘을 적용할 넘어짐 상태가 없다. |
| 267 | Physical Animation | 제외 | — | [CH](../src/entities/PacerCharacter.js) | **충돌·장면**. 일반 달리기와 유도 제스처뿐이다. 관절에 강체 제약·힘을 적용할 넘어짐 상태가 없다. |
| 268 | Cloth Simulation | 제외 | — | [CH](../src/entities/PacerCharacter.js) | **성능·구조**. 기본 GLB 옷은 스킨에 붙어 있고 개별 직물 sim mesh가 없다. |
| 269 | Hair / Groom | 대체 | L–U · XR | [GLB](../assets/models/pacer_runner.glb) | 기본 GLB의 shared_hair_brown 일반 삼각형 재질로 머리를 그린다. 털 다발·strand solver는 없다. |
| 270 | Strand Hair | 대체 | L–U · XR | [GLB](../assets/models/pacer_runner.glb) | 기본 GLB의 shared_hair_brown 일반 삼각형 재질로 머리를 그린다. 털 다발·strand solver는 없다. |
| 271 | Facial Animation | 제외 | — | [GLB](../assets/models/pacer_runner.glb)·[CH](../src/entities/PacerCharacter.js) | **충돌·장면**. 기본 러너 GLB의 모든 primitive에 morph targets가 없다. 고개 회전을 얼굴 표정으로 세지 않는다. |
| 272 | Blend Shapes / Morph Targets | 제외 | — | [GLB](../assets/models/pacer_runner.glb)·[CH](../src/entities/PacerCharacter.js) | **충돌·장면**. 기본 러너 GLB의 모든 primitive에 morph targets가 없다. 고개 회전을 얼굴 표정으로 세지 않는다. |
| 273 | Eye Shading | 대체 | L–U · XR | [GLB](../assets/models/pacer_runner.glb)·[CH](../src/entities/PacerCharacter.js) | 기본 모델의 eye black/white·skin은 일반 glTF PBR. 각막·피부 다층 산란은 없다. |
| 274 | Skin Shading | 대체 | L–U · XR | [GLB](../assets/models/pacer_runner.glb)·[CH](../src/entities/PacerCharacter.js) | 기본 모델의 eye black/white·skin은 일반 glTF PBR. 각막·피부 다층 산란은 없다. |
| 275 | Secondary Motion | 적용 | L–U · XR | [CH](../src/entities/PacerCharacter.js) | 손목 위상을 팔에서 늦춰 손짓의 후속 움직임을 만든다. 천·머리 물리와 다르다. |
| 276 | Retargeting | 대체 | L–U · XR | [CH](../src/entities/PacerCharacter.js) | 사용자가 불러온 GLB 자체 클립·본 이름을 사용한다. 기본 클립을 다른 골격으로 변환하지 않는다. |

### VFX & Physics (15)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 277 | Particle Systems | 적용 | L–U · XR | [AP](../src/shaders/AtmosphereParticles.js) | 점 버퍼 하나를 그리고 버텍스 셰이더가 개별 먼지·꽃씨 위치를 시간과 바람에서 계산한다. |
| 278 | GPU Particles | 적용 | L–U · XR | [AP](../src/shaders/AtmosphereParticles.js) | 점 버퍼 하나를 그리고 버텍스 셰이더가 개별 먼지·꽃씨 위치를 시간과 바람에서 계산한다. |
| 279 | Niagara-style VFX | 대체 | L–U · XR | [AP](../src/shaders/AtmosphereParticles.js) | 전용 셰이더로 입자를 움직인다. 그래프형 Niagara 이벤트/시뮬레이션 런타임은 없다. |
| 280 | Flipbook Textures | 대체 | L–U · XR | [AP](../src/shaders/AtmosphereParticles.js) | 점의 내부 무늬를 gl_PointCoord로 그린다. 프레임 atlas 애니메이션은 없다. |
| 281 | Soft Particles | 대체 | L–U · XR | [AP](../src/shaders/AtmosphereParticles.js) | 가장자리 알파는 부드럽지만 불투명 장면 깊이와의 교차 거리에 따라 소멸시키지는 않는다. |
| 282 | Fluid Simulation | 대체 | L–U · XR | [W](../src/materials/RiverSurface.js) | 강은 분석적 파형·거품 셰이더다. 유체의 속도/압력 격자를 시간 적분하지 않는다. |
| 283 | Smoke / Fire Simulation | 제외 | — | [L](../src/world/LandmarksManager.js) | **충돌·장면**. 달리기 경로에 연기·화재·파괴 이벤트가 없다. 바위 절단면은 고정 생성 형상이다. |
| 284 | Destruction | 제외 | — | [L](../src/world/LandmarksManager.js) | **충돌·장면**. 달리기 경로에 연기·화재·파괴 이벤트가 없다. 바위 절단면은 고정 생성 형상이다. |
| 285 | Fracture | 제외 | — | [L](../src/world/LandmarksManager.js) | **충돌·장면**. 달리기 경로에 연기·화재·파괴 이벤트가 없다. 바위 절단면은 고정 생성 형상이다. |
| 286 | Rigid Body Physics | 제외 | — | [AI](../src/entities/PacerAI.js)·[C](../src/xr/LocomotionController.js) | **충돌·장면**. 러너 위치는 경로·지형을 따라 결정한다. 강체 충격/연체 변형을 푸는 세계가 없다. |
| 287 | Vehicle Physics | 제외 | — | [AI](../src/entities/PacerAI.js) | **충돌·장면**. 코스에 운전 가능한 차량이나 바퀴 동역학이 없다. |
| 288 | Soft Body | 제외 | — | [AI](../src/entities/PacerAI.js)·[C](../src/xr/LocomotionController.js) | **충돌·장면**. 러너 위치는 경로·지형을 따라 결정한다. 강체 충격/연체 변형을 푸는 세계가 없다. |
| 289 | Debris | 적용 | L–U · XR | [L](../src/world/LandmarksManager.js) | 길가에 작은 돌·가지·부러진 통나무를 배치한다. 충격으로 날아가는 물리 파편은 아니다. |
| 290 | Impact Effects | 제외 | — | [AI](../src/entities/PacerAI.js) | **충돌·장면**. 유도 러너의 주행에 충돌 데미지·착탄 이벤트가 없다. |
| 291 | Screen-Space Effects | 적용 | M–U 평면 | [P](../src/post/TiltShiftPostProcess.js) | 평면 후처리가 scene color·depth를 사용한다. 양안 VR은 별도 직접 렌더다. |

### Game Feel (14)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 292 | Hit Stop | 제외 | — | [C](../src/xr/LocomotionController.js) | **충돌·장면**. 타격 이벤트가 없으며 달리기를 동결하거나 HMD 시점을 인위적으로 흔들지 않는다. |
| 293 | Screen Shake | 제외 | — | [C](../src/xr/LocomotionController.js) | **충돌·장면**. 타격 이벤트가 없으며 달리기를 동결하거나 HMD 시점을 인위적으로 흔들지 않는다. |
| 294 | Camera Lag / Smoothing | 적용 | L–U · XR | [C](../src/xr/LocomotionController.js) | 수평 진행방향과 평면 화면의 시선 복원·센서 입력을 보간한다. HMD 회전 지연은 추가하지 않는다. |
| 295 | Camera Look-Ahead | 적용 | L–U · XR | [AI](../src/entities/PacerAI.js)·[C](../src/xr/LocomotionController.js) | 앞선 페이서/길의 접선을 따라 평면 카메라의 시선을 복원한다. HMD의 실제 머리 방향은 유지. |
| 296 | Coyote Time | 제외 | — | [C](../src/xr/LocomotionController.js) | **충돌·장면**. 절벽에서 떨어지거나 점프하는 게임이 아니다. 발판 이탈 뒤 점프 유예가 필요 없다. |
| 297 | Input Buffering | 대체 | L–U · XR | [C](../src/xr/LocomotionController.js) | 키 상태·달리기 에너지/걸음 cadence를 누적한다. 다음 액션 예약 큐는 없다. |
| 298 | Animation Canceling | 제외 | — | [CH](../src/entities/PacerCharacter.js) | **충돌·장면**. 전투 액션·취소 창이 없다. 달리기와 손짓 상태를 부드럽게 전환한다. |
| 299 | Juice | 적용 | L–U · XR | [AI](../src/entities/PacerAI.js)·[CH](../src/entities/PacerCharacter.js)·[AP](../src/shaders/AtmosphereParticles.js) | 앞서 달리는 페이서의 손짓·박자와 날리는 입자로 환경 반응을 보여 준다. |
| 300 | Haptics / Rumble | 적용 Δ | XR · 지원 기기 | [C](../src/xr/LocomotionController.js)·[M](../src/main.js) | 기본 꺼짐. 실제 HMD 걸음 이벤트에서 지원 actuator가 있는 손을 교대로 짧게 울린다. 물리 촉감·기종 호환은 미검증. |
| 301 | Responsive Controls | 적용 | L–U · XR | [C](../src/xr/LocomotionController.js) | 키·터치·센서·HMD 보폭을 받고 accel/decel과 시선 보간으로 속도 급변을 제한한다. |
| 302 | Easing Curves | 적용 | L–U · XR | [C](../src/xr/LocomotionController.js) | 키·터치·센서·HMD 보폭을 받고 accel/decel과 시선 보간으로 속도 급변을 제한한다. |
| 303 | Squash & Stretch | 제외 | — | [CH](../src/entities/PacerCharacter.js) | **충돌·장면**. 실제 사람 비례의 실루엣을 보존한다. 러너 몸통에 cartoon squash/stretch를 적용하지 않는다. |
| 304 | Anticipation | 대체 | L–U · XR | [AI](../src/entities/PacerAI.js) | 앞쪽 커브를 보고 대기 거리를 조절한다. 점프/타격 선행 모션 클립은 없다. |
| 305 | Follow-Through | 적용 | L–U · XR | [CH](../src/entities/PacerCharacter.js) | 손목의 위상을 팔보다 늦춰 흔들림이 끝을 따라오게 한다. |

### Audio (12)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 306 | Spatial Audio | 적용 Δ | L–U · XR | [AU](../src/audio/SoundscapeEngine.js)·[M](../src/main.js) | 페이서·강 위치를 head-space로 바꾸고 역거리감쇠와 방위를 기존 신호에만 적용한다. HRTF 경로는 티어와 기기 지원 조건. |
| 307 | HRTF | 적용 Δ | M–U / XR(M) | [AU](../src/audio/SoundscapeEngine.js) | 페이서 M+ HRTF, 강 H+ HRTF. 나머지는 equal-power이며 PannerNode 미지원 시 stereo/gain으로 대체한다. |
| 308 | Occlusion / Obstruction | 적용 Δ | H/U 평면 | [AU](../src/audio/SoundscapeEngine.js) | 2~22m의 귀–페이서 사이에서 H:3/U:6회 지형 높이를 샘플해 차폐시 저역통과한다. 나무·개별 소품·회절은 계산하지 않는다. |
| 309 | Reverb Zones | 적용 Δ | H/U 평면 | [AU](../src/audio/SoundscapeEngine.js) | 협곡·개울에서 기존 발소리의 초기 반사 send를 올린다. 2탭 delay+감쇠 피드백이며 실측 공간 IR·음선 추적은 아니다. |
| 310 | Convolution Reverb | 대체 Δ | H/U 평면 | [AU](../src/audio/SoundscapeEngine.js) | IR 컨볼루션 대신 제한한 두 초기 반사 지연과 감쇠 피드백을 쓴다. 하이엔드 전 기기 잔향과 동일하지 않다. |
| 311 | Ambisonics | 제외 | — | [AU](../src/audio/SoundscapeEngine.js) | **성능·구조**. 앰비소닉 채널 부호화와 헤드 회전 디코더가 없다. 기존 믹스는 스테레오 중심이다. |
| 312 | Procedural Audio | 적용 | L–U · XR | [AU](../src/audio/SoundscapeEngine.js) | 기존 절차 음악/음원의 주행 속도·테마 연동 동작은 유지한다. 신규 악곡·효과음은 작성하지 않았다. 이번 변경은 레벨/공간화·스케줄러 관리에 한정된다. |
| 313 | Adaptive Music | 적용 | L–U · XR | [AU](../src/audio/SoundscapeEngine.js) | 기존 절차 음악/음원의 주행 속도·테마 연동 동작은 유지한다. 신규 악곡·효과음은 작성하지 않았다. 이번 변경은 레벨/공간화·스케줄러 관리에 한정된다. |
| 314 | Dynamic Mixing | 적용 Δ | L–U · XR | [AU](../src/audio/SoundscapeEngine.js) | 바이옴별 기존 레이어 게인·거리감쇠/EQ, 음악 mute gate와 peak compressor로 혼합한다. 누락된 예약 이벤트는 재개 때 건너뛰고 호출당 최대 8개를 처리한다. brick-wall limiter는 아니다. |
| 315 | Footstep Surface Detection | 적용 Δ | L–U · XR | [C](../src/xr/LocomotionController.js)·[AU](../src/audio/SoundscapeEngine.js) | 걸음 이벤트의 흙/나무다리 판정을 유지하고 흙 신호는 바이옴에 따라 기존 high-shelf EQ를 사용한다. 새 샘플은 추가하지 않았다. |
| 316 | Doppler Effect | 제외 | — | [AU](../src/audio/SoundscapeEngine.js) | **충돌·장면**. 페이서 신호는 거리/방위를 사용한다. 상대 방사 속도로 주파수를 이동하지 않는다. |
| 317 | Ambient Soundscapes | 적용 Δ | L–U · XR | [AU](../src/audio/SoundscapeEngine.js) | 기존 바람·강 신호의 레이어 게인과 거리를 혼합한다. 강은 근처 스플라인 단면 위치에서 들리도록 별도 공간화한다. |

### World Building (17)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 318 | World Partition / Streaming | 적용 | L–U · XR | [T](../src/world/TerrainChunkManager.js) | 경로를 청크로 나누고 플레이어 이동에 맞춰 생성·회수한다. |
| 319 | Open World Streaming | 대체 | L–U · XR | [T](../src/world/TerrainChunkManager.js) | 경로 앞뒤를 따라 무한히 확장한다. 자유 2D 월드의 모든 방향을 비동기 로딩하는 체계는 아니다. |
| 320 | Procedural Content Generation (PCG) | 적용 | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js) | 시드·바이옴 규칙으로 경로·높이·식생과 소품을 조합한다. |
| 321 | Data Layers | 대체 | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[M](../src/main.js) | 지형·식생·랜드마크·원경이 모듈별로 생성된다. 작가 편집용 데이터 레이어 전환 도구는 없다. |
| 322 | Level Instances | 대체 | L–U · XR | [L](../src/world/LandmarksManager.js) | 교량과 랜드마크의 모듈을 반복 배치한다. 준비된 레벨 파일 전체를 인스턴스화하지는 않는다. |
| 323 | Landscape Sculpting | 적용 | L–U · XR | [TR](../src/world/TrailSpline.js)·[T](../src/world/TerrainChunkManager.js) | 구간 종류·스플라인 횡단 위치에 따라 수로/급경사/언덕의 정점 높이를 생성한다. 수동 조각 브러시는 없다. |
| 324 | Spline Tools | 적용 | L–U · XR | [TR](../src/world/TrailSpline.js)·[T](../src/world/TerrainChunkManager.js) | 경로 프레임·접선·횡방향에서 지형 리본, 길 가장자리, 다리를 만든다. 편집기 플러그인은 아니다. |
| 325 | Road Generation | 적용 | L–U · XR | [TR](../src/world/TrailSpline.js)·[T](../src/world/TerrainChunkManager.js) | 경로 프레임·접선·횡방향에서 지형 리본, 길 가장자리, 다리를 만든다. 편집기 플러그인은 아니다. |
| 326 | Set Dressing | 적용 | L–U · XR | [L](../src/world/LandmarksManager.js) | 개울의 목교, 산길 돌무더기·썩은 나무, 초원의 풍차로 장소와 사람이 다닌 흔적을 구분한다. |
| 327 | Environmental Storytelling | 적용 | L–U · XR | [L](../src/world/LandmarksManager.js) | 개울의 목교, 산길 돌무더기·썩은 나무, 초원의 풍차로 장소와 사람이 다닌 흔적을 구분한다. |
| 328 | Composition | 적용 | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[V](../src/world/VistaRidgeLayer.js)·[L](../src/world/LandmarksManager.js) | 흙길의 명도 띠가 중경의 페이서와 원경 능선으로 이어지도록 도로와 시야를 분리한다. |
| 329 | Leading Lines | 적용 | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[V](../src/world/VistaRidgeLayer.js)·[L](../src/world/LandmarksManager.js) | 흙길의 명도 띠가 중경의 페이서와 원경 능선으로 이어지도록 도로와 시야를 분리한다. |
| 330 | Value Hierarchy | 적용 | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[V](../src/world/VistaRidgeLayer.js)·[L](../src/world/LandmarksManager.js) | 흙길의 명도 띠가 중경의 페이서와 원경 능선으로 이어지도록 도로와 시야를 분리한다. |
| 331 | Color Scripting | 적용 | L–U · XR | [M](../src/main.js)·[U](../src/shaders/SharedUniforms.js) | 숲의 석양과 초원의 밝은 광색/안개가 경계에서 바이옴 가중치로 전환된다. |
| 332 | Silhouette Readability | 적용 | L–U · XR | [V](../src/world/VistaRidgeLayer.js)·[AI](../src/entities/PacerAI.js) | 앞서 달리는 인물, 줄기 사이 빈 곳과 원경 능선을 서로 다른 깊이대로 배치한다. |
| 333 | Scale Reference | 적용 | L–U · XR | [CH](../src/entities/PacerCharacter.js)·[C](../src/xr/LocomotionController.js) | 기본 러너를 1.70m에 맞추고 플레이어 눈높이를 1.62m로 설정한다. |
| 334 | Clutter / Props | 적용 | L–U · XR | [L](../src/world/LandmarksManager.js)·[F](../src/world/FoliageManager.js) | 지면의 돌·뿌리·목재 등 활주선 주변의 클러터를 청크별로 배치한다. |

### Performance (11)

| # | 원문 기법 | 판정 | 경로¹ | 소스 | 적용 범위·대체 방식·제외 사유 |
|---:|---|:---:|---|---|---|
| 335 | Frame Budget | 적용 Δ | L–U 평면 | [Q](../src/render/QualityProfiles.js) | 60Hz를 목표로 연속 과부하/여유 창을 판정한다. 성능 목표이지 기기별 실측 FPS나 XR 주사율이 아니다. |
| 336 | GPU Profiling | 적용 Δ | 지원 기기 | [Q](../src/render/QualityProfiles.js) | EXT_disjoint_timer_query_webgl2가 있을 때 비동기 GPU 시간을 수집한다. 미지원/무효 샘플은 0ms 대신 null. |
| 337 | Draw Call Batching | 적용 | L–U · XR | [F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js) | 종류별 InstancedMesh·정적 부품 merge로 여러 오브젝트를 묶는다. |
| 338 | Async Compute | 제외 | — | [Q](../src/render/QualityProfiles.js) | **플랫폼**. WebGL은 앱이 별도의 비동기 compute queue에 일을 제출할 인터페이스를 제공하지 않는다. |
| 339 | Shader Caching | 적용 | L–U · XR | [MAT](../src/materials/PBRMaterials.js) | 재질 종류마다 customProgramCacheKey를 주고 Three 프로그램 캐시를 재사용한다. 세션 간 드라이버 캐시 보장은 아니다. |
| 340 | PSO Precaching | 대체 | L–U · XR | [S](../src/shaders/PhysicalSunsetSky.js) | PMREM cubemap shader를 선컴파일한다. 네이티브 PSO 캐시나 모든 게임 재질의 warm-up이 아니다. |
| 341 | Variable Rate Shading | 대체 Δ | XR · 지원 기기 | [M](../src/main.js)·[Q](../src/render/QualityProfiles.js) | XR 세션 지원 시 fixed foveation을 요청한다. 픽셀별 VRS 맵 생성이나 하드웨어 적용 검증은 아니다. |
| 342 | Overdraw Reduction | 적용 Δ | L–U · XR | [MAT](../src/materials/PBRMaterials.js)·[F](../src/world/FoliageManager.js) | 기존 식생의 alpha test, 불투명 3D grass blade와 초원 활엽수 near canopy를 사용한다. 원거리 7종 impostor와 배치 제한으로 겹침 비용을 줄인다. overdraw 0이나 활엽수 near triangle 비용 감소를 뜻하지 않는다. |
| 343 | Memory Streaming | 적용 | L–U · XR | [T](../src/world/TerrainChunkManager.js)·[F](../src/world/FoliageManager.js)·[L](../src/world/LandmarksManager.js) | 지형·식생·랜드마크 슬롯을 재사용해 현재 경로 범위의 렌더 자산만 활성화한다. 전체 힙이 항상 일정함을 보장하지 않는다. |
| 344 | Bindless Rendering | 제외 | — | [Q](../src/render/QualityProfiles.js) | **플랫폼**. WebGL의 일반 바인딩을 사용한다. 네이티브 bindless descriptor heap은 없다. |
| 345 | Render Graph | 대체 | L–U · 조합별 | [M](../src/main.js)·[P](../src/post/TiltShiftPostProcess.js)·[I](../src/post/IndirectLightPass.js) | 직접 경로와 HDR 장면→선택적 간접광/노출→합성 패스를 명시적으로 분기한다. 리소스 수명·의존성을 동적으로 스케줄하는 범용 graph는 없다. |

## 재현과 한계

후속 수정의 세부 수치와 단계별 검증 범위는 [검증 문서](GRAPHICS_VALIDATION.md)에 둔다. 초원 활엽수는 수관/가지 연결, 7종 impostor와 61,096/23,458 기하 검증을 완료했다. 흙길에는 1.6m tile 경계의 원본 색·높이 단절을 고치고 연속 stochastic 배치를 더했다. 동결된 후속 지면 코드에서 4티어×5 근접 자세(20/20)와 4티어×6바이옴 정면 화면(24/24) JS/GL 오류 0. Medium의 첫 정면 스위프는 외부 모듈 CDN 연결 리셋으로 앱 초기화 전에 중단됐으나 새로 로드한 재시험 6/6도 오류 0으로 통과했다.

- **화면 비교:** 같은 URL, 같은 브라우저, 같은 viewport에서 `?quality=high&adaptive=0`처럼 품질과 해상도 적응을 명시한다. 숫자키 1~6은 바이옴 이동에 사용한다. 서로 다른 바이옴이나 다른 등급의 정지 화면으로 전환 성능을 단정하지 않는다.
- **브라우저 화면:** Mac Chrome 159, ANGLE/Apple M2 Metal, 960×600 DPR 1에서 고정 시드·같은 카메라로 6개 바이옴 × 4티어(24화면)를 비교했다. 이 개편 단계의 실행에서 JS·GL 오류 0. 후속 수면 패치의 Moss Creek/Cliffside Gorge × 4티어(8화면)도 오류 0. 마지막 반사 후보 선택 순서 교정 후 High 두 바이옴을 별도 새로 로드해 오류 0. Graphics 메뉴의 티어 왕복, ACES/AgX, Reduce lens 상태와 저장값/실행 분기도 대조했다. 숲 48m의 길을 막던 검은 뿌리와 규칙적인 흙 줄무늬는 동일 시점 전후 화면에서 사라졌다.
- **짧은 GPU 측정:** 비교 당시 빌드의 같은 48m 정지 장면·`adaptive=0`에서 46프레임 예열 뒤 120 RAF를 수집했다. 기준과 4티어 모두 프레임 간격 p50/p95 ≈ 16.7ms. GPU 타이머 중앙값은 L/M/H/U 4.89/3.59/5.00/4.75ms지만 티어당 6샘플뿐이다. 후속 셰이더 수정 각각의 증분 비용을 분리한 측정이 아니다. vsync에 묶인 한 장면의 결과로 티어 비용 순서, 최대 FPS, 장시간 주행이나 Quest 성능을 추론하지 않는다.
- **수면 확인:** H/U에서 Creek 실제 장면 반사(320×200 / 512×320), L/M은 해석 반사. 최종 High Gorge는 가장 가까운 가시 수면의 시점 높이 차가 8m를 넘어 캡처 비활성. 지역 전체의 고정 스위치가 아니다. 같은 Creek 고정 카메라의 물 ROI (x510..954, y260..313)에서 0.5초간 RGB 프레임 차의 채널별 평균 절댓값은 기준 43.7 / 16.1 / 9.2, 1차 개편 6.4 / 4.1 / 3.6, 최종 High 19.7 / 15.6 / 16.4였다. 휘도 표준편차 26.3→15.6→27.8. 이 값으로 물리 정확도나 실제 유속을 검증한 것은 아니다.
- **월드 비용:** 수면 메시를 늘리기 전 48m 숲 지점에서 지형·식생·랜드마크 세 모듈의 **프러스텀 컬링 전 삼각형**은 기준 1,680,414개, L/M/H/U 211,148 / 323,196 / 468,810 / 656,844개였다. 저면수 나무 카드는 처음에 원본을 두 방향으로 구워야 한다. 해당 생성 단계는 단일 측정에서 16→121ms로 늘었다. 이 숫자는 전체 게임의 FPS·GPU 시간이나 headset 열부하가 아니다.
- **월드 회귀:** Three r164 환경에서 6개 바이옴과 22km 워프 후 재활용, 경계 위치·법선, 지면 접지와 배치 수를 확인했다. 추가 수면 기하 검사(6개 바이옴, 22km 워프·재생성)도 10,450개 통과, 17개 wet 청크와 16개 인접 구간의 위치/수심/바이옴 속성 경계 오차는 0이었다. 모든 기법이 개별 시각 A/B 테스트를 받은 것은 아니다.
- **실행 테스트:** [품질 정책 테스트](../tests/quality-profiles.test.mjs)는 기본값/URL/저장값, XR 티어 상한, 64샘플 예산 hysteresis, GPU 쿼리 fallback·폐기를 검사한다. Mac에서 `node --test tests/quality-profiles.test.mjs` 재실행: 5/5 통과. 실제 GPU·헤드셋 성능 측정과는 별개다.
- **오디오·입력:** 기존 음원 라우팅, 공간화·바이옴 믹스, 음악 mute gate·스케줄러 재시작/백로그 제어와 XR 걸음 pulse를 Chrome에서 무음 검증했다(후속 30/30). 기준 커밋과 테마 자료부 7,334바이트 및 `_scheduleStep`부터 `triggerPlayerStep` 바로 앞까지 기존 음표/신스 생성 코드 11,781바이트가 동일함을 별도 비교했다. 실물 HMD 진동·사람의 청음은 미검증.
- **헤드셋:** 실제 Quest의 양안 시인성, VR 장시간 frame pacing, 컨트롤러 촉감은 해당 기기에서 다시 확인해야 한다. GPU 타이머가 없는 환경에서 프레임 간격을 GPU 실행 시간으로 대체하지 않는다.
