# 에셋 출처와 라이선스

## AetherAI 무료 에셋

`apps/client/public/art/` 의 PNG 18장.

- **출처:** AetherAI — <https://www.aetherforgeai.com/ko> (무료 에셋)
- **라이선스:** AetherAI 무료 에셋 라이선스 (최종 업데이트 2026-06-29)
- **크레딧:** `Pixel Art Assets by AetherAI` — 표기는 선택이지만 남겨 둔다.

### 라이선스 요약

| | |
|---|---|
| 개인 · 상업 프로젝트 사용 | 허용 |
| 색상 변경 · 수정 · 애니메이션 · 2차 가공 | 허용 |
| 에셋이 포함된 완성물의 배포 | 허용 |
| 오픈소스 프로젝트 · 공개 저장소(GitHub 등) 포함 | **허용** (게임의 일부로서) |
| 원본을 별도 에셋 팩으로 재배포 | **금지** |
| 원본 재판매 · 다른 에셋 마켓 업로드 | **금지** |
| 소유권 주장 | **금지** |

에셋은 "있는 그대로(AS IS)" 제공된다.

> 이 저장소는 게임의 일부로 에셋을 포함하므로 허용 범위 안이다.
> **`apps/client/public/art/` 만 따로 떼어 배포하지 말 것** — 그건 금지된
> "에셋 팩 재배포"에 해당한다.

---

## 카탈로그 규모 (2026-07-31 기준)

**총 15,210개 · 28개 카테고리 · 스타일은 전부 `32px`.**

목록 페이지는 한 번에 40개씩만 보여주고 스크롤로 이어 받는다(총 381페이지).
카테고리 필터를 열지 않으면 첫 40개만 보이므로 **"이 세트에는 X가 없다"고
판단하기 전에 반드시 카테고리를 확인할 것.**

| 카테고리 | 개수 | | 카테고리 | 개수 |
|---|---:|---|---|---:|
| Character | 2,388 | | Gathering Materials | 366 |
| Daily Tools | 1,607 | | Event Items | 341 |
| Electronics | 1,598 | | Consumables | 312 |
| Building | 1,201 | | Whip, Scythe, Shield | 257 |
| Monster | 1,158 | | Alchemy Materials | 228 |
| Monster Loot | 634 | | Sword, Greatsword, Dagger | 216 |
| Prop | 621 | | Textile Materials | 211 |
| Daily Life Materials | 489 | | Necklace, Earrings, Ring, Bracelets | 197 |
| Staff, Wand, Orb, Spellbook | 466 | | Bow, Crossbow, Gun | 179 |
| Axe, Hammer, Mace | 435 | | Spear, Polearm, Gauntlet | 173 |
| Leather Armor | 427 | | Head Accessory, Wings | 161 |
| Minerals & Gem Materials | 426 | | Belt, Cape, Cloak, Mask, Shoulder | 152 |
| Cloth Armor | 424 | | Seal, Talisman, Artifact, Emblem | 150 |
| Plate Armor | 393 | | | |

---

## 원본 규격과 처리

원본은 **32×32 픽셀 아트를 정확히 16배 확대한 512×512 PNG** 다.
16×16 블록이 단색인지 검사했고 **불일치 0개**였다 — 손실 없는 정수배 확대다.

따라서 런타임에 1/16 로 NEAREST 축소하면 원작자가 그린 32×32 격자가 그대로
복원된다. 이 처리는 `apps/client/src/render/artAssets.ts` 한 곳에서 한다.

- 저장소에는 **손대지 않은 원본**이 들어간다(라이선스상 안전, 재현 가능).
- 별도 빌드 단계나 이미지 라이브러리를 추가하지 않았다.
- 32×32 캔버스 안에서 그림 위치가 에셋마다 달라서, 구운 뒤 **알파 경계 상자를
  재어 발밑 앵커를 계산**한다. 안 그러면 캐릭터가 공중에 뜨거나 땅에 박힌다.

**검증**(브라우저에서 원본 PNG → 굽기 → 월드 렌더 → 저해상도 타깃까지 대조):

| 대상 | 불투명 픽셀 | 일치 |
|---|---:|---:|
| 플레이어 `hero-2` | 448 | 448 |
| 소품 `pillar` | 406 | 406 |

색이 하나라도 섞였다면 보간이 일어났다는 뜻이다.

---

## 파일 대응

원본 주소는 `https://cdn.aetherforgeai.com/assets/<id>.png`.

### 플레이어 (Character)

세션 ID 해시로 배정한다 — 서버가 정해 주지 않아도 모든 클라이언트가 같은
사람에게 같은 외형을 준다 (`heroForSession`).

| 파일 | 원본 id | 외형 |
|---|---|---|
| `hero-0.png` | `38c68be1-2f24-46fe-972b-0d7491c81a4a` | 갈색 코트 · 청록 모자 |
| `hero-1.png` | `1c941a21-67ad-4ee6-b149-a4bec18a8053` | 청록 멜빵바지 |
| `hero-2.png` | `5e6ee900-09a2-45f6-92ab-fc5501c9cd28` | 흰 셔츠 · 남색 바지 |
| `hero-3.png` | `cb2aa10b-8015-46c9-9c26-1c745b3d7a4c` | 녹색 재킷 · 흰 머리 |
| `hero-4.png` | `532ccc6c-5c28-4a06-9a7f-b1090ad1e79c` | 분홍 머리 · 검은 옷 |
| `hero-5.png` | `03100138-10e5-4eb9-81c1-3a253d23e7bc` | 삼각모 · 검은 코트 |

> **Character 2,388개 중 절반쯤은 흉상(머리+어깨)이다.** 탑다운에 쓸 수 없어서
> 120장을 받아 알파 실루엣으로 걸렀다 — 아래쪽 여섯 줄에서 "떨어진 덩어리 2개"
> (= 다리 사이 틈)가 3줄 이상 나오는 것만 전신으로 본다. 120장 중 22장이 통과했다.

### 화톳불과 맵 소품

| 파일 | 원본 id | 카테고리 |
|---|---|---|
| `brazier.png` | `60294f22-5bc3-4ded-8f2d-32caac37c996` | Daily Tools (불이 표현된 화로) |
| `log.png` | `b2d830b3-dbcc-4118-bc5a-2f38a9d5da4f` | Gathering Materials (장작) |
| `shade.png` | `5183901a-e4d8-405a-ba68-157dfd69ada8` | Monster (그늘것) |
| `tent.png` | `31c17f96-f9a1-414b-977b-0d9a3a7839b5` | Prop |
| `chest.png` | `45f5001f-5bc9-4465-8284-a0c683b37bbe` | Prop |
| `pillar.png` | `53350e87-ed2f-441e-b09c-02154aa6bf41` | Prop |
| `mosslog.png` | `e210823e-6c76-48b9-b767-e83e15367867` | Prop |
| `urn.png` | `2a4bad48-8f17-4b31-a3fa-4da6e237595a` | Prop |
| `statue.png` | `f31aae68-a1ab-469b-8d47-10246baa99ce` | Prop |
| `pelt.png` | `1af8f785-de3d-4850-876d-5a1b3a80f0fd` | Prop |
| `church.png` | `37c9bce2-9065-4cbd-9ab8-9ab1158e43dd` | Building |
| `dome.png` | `8482a14b-279d-4ab3-aef3-012d2a3483a5` | Building |
| `windmill.png` | `c24b23ba-5bc2-46ab-9e39-33e2f94bc0cd` | Building |
| `ore.png` | `4fff1ebd-cd48-45d0-ac41-4cf7a7347cf5` | Gathering Materials |

---

## 알려진 한계

**방향이 하나뿐이다.** 무료 카탈로그의 캐릭터는 낱장 정면 이미지라 방향별·
프레임별 시트가 없다. 그래서 좌우는 스프라이트를 뒤집어 표현하고, 위/아래는
같은 그림을 쓴다. 진짜 4방향과 걷기 프레임은 시트를 따로 구하거나 만들어야 한다.
(사이트의 유료 기능인 "스프라이트 생성"이 낱장 이미지로 시트를 만들어 주는
도구다 — 그쪽으로 해결할 수 있다.)

**지형 타일이 없다.** 28개 카테고리에 타일셋이 없어서 바닥·벽은 여전히 코드로
그린 단색 사각형이다 (`apps/client/src/render/textures.ts`).

**적도 방향이 하나뿐이다.** Monster 에셋은 측면 포즈 낱장이라, 진행 방향에 따라
좌우로만 뒤집는다. 위아래로 갈 때는 옆모습 그대로다.
