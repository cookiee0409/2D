import { COLLISION, tileCenter } from "./map";
import { CONFIG } from "./constants";
import type { LandmarkKind, Point2D } from "./types";

/**
 * 맵에 놓이는 장식 소품.
 *
 * 순수하게 시각용이다 — 서버는 이 파일을 판정에 쓰지 않는다. 그런데도 shared 에
 * 두는 이유는 **충돌 맵과의 불변식을 테스트로 묶어두기 위해서**다.
 *
 * 원본이 남긴 가장 비싼 교훈이 "충돌체가 비주얼보다 커서 보이지 않는 벽이 생겼다"
 * 였다. 여기서는 그 문제를 아예 발생시키지 않는 방식을 택했다 —
 * **소품은 이미 벽인 2×2 타일 위에만 놓는다.** 벽이 아닌 곳에 큰 물체를 그리면
 * 플레이어가 그 위를 통과해 이상해 보이고, 통과를 막으려고 충돌을 덧붙이는
 * 순간 비주얼과 판정이 어긋나기 시작한다.
 *
 * (col, row) 는 2×2 블록의 **좌상단** 타일이다. 스프라이트(32×32)가 그 블록을
 * 정확히 덮는다.
 */
/**
 * 소품으로 쓸 수 있는 에셋 이름.
 *
 * 문자열로 두면 오타가 런타임 경고("알 수 없는 소품")로만 새어 소품 하나가
 * 조용히 사라진다. 유니온으로 묶고, 클라이언트 로더가 이 목록을 전부 덮는지
 * 컴파일 타임에 확인한다(`artAssets.ts`).
 */
export const PROP_ART_KEYS = [
  "tent",
  "chest",
  "pillar",
  "mosslog",
  "urn",
  "statue",
  "pelt",
  "church",
  "dome",
  "windmill",
  "ore"
] as const;

export type PropArtKey = (typeof PROP_ART_KEYS)[number];

export interface PropPlacement {
  readonly art: PropArtKey;
  readonly col: number;
  readonly row: number;
}

export const PROPS: readonly PropPlacement[] = [
  { art: "church", col: 5, row: 5 },
  { art: "pillar", col: 12, row: 4 },
  { art: "statue", col: 20, row: 2 },
  { art: "tent", col: 21, row: 8 },
  { art: "chest", col: 25, row: 8 },
  { art: "urn", col: 33, row: 4 },
  { art: "dome", col: 38, row: 5 },
  { art: "ore", col: 41, row: 10 },
  { art: "mosslog", col: 15, row: 12 },
  { art: "pelt", col: 29, row: 11 },
  { art: "windmill", col: 34, row: 15 },
  { art: "pillar", col: 13, row: 22 },
  { art: "urn", col: 9, row: 27 },
  { art: "mosslog", col: 5, row: 32 },
  { art: "tent", col: 6, row: 37 },
  { art: "chest", col: 11, row: 41 },
  { art: "ore", col: 21, row: 40 },
  { art: "statue", col: 24, row: 44 },
  { art: "church", col: 37, row: 36 },
  { art: "pelt", col: 41, row: 40 },
  { art: "dome", col: 42, row: 33 }
];

/**
 * 방어물은 자유 배치가 아니라 화톳불 주변의 슬롯에만 놓는다.
 *
 * 길을 완전히 막거나 클라이언트·서버 충돌 판정이 갈라지는 문제를 피하면서도,
 * 어느 방향을 먼저 지킬지는 팀이 선택하게 한다.
 */
export interface DefenseSlot extends Point2D {
  readonly id: string;
}

export const DEFENSE_SLOTS: readonly DefenseSlot[] = [
  { id: "north", x: CONFIG.BONFIRE_X, y: CONFIG.BONFIRE_Y - 52 },
  { id: "north-east", x: CONFIG.BONFIRE_X + 46, y: CONFIG.BONFIRE_Y - 30 },
  { id: "south-east", x: CONFIG.BONFIRE_X + 46, y: CONFIG.BONFIRE_Y + 30 },
  { id: "south", x: CONFIG.BONFIRE_X, y: CONFIG.BONFIRE_Y + 52 },
  { id: "south-west", x: CONFIG.BONFIRE_X - 46, y: CONFIG.BONFIRE_Y + 30 },
  { id: "north-west", x: CONFIG.BONFIRE_X - 46, y: CONFIG.BONFIRE_Y - 30 }
];

/**
 * 기존 장식 가까이의 걸을 수 있는 칸에만 랜드마크 반짝임을 둔다.
 *
 * 큰 소품 자체는 벽 위에 있어 통과할 수 없고, 이 좌표는 바로 옆 바닥이라
 * "상자를 보는데 몸이 통과한다"는 문제 없이 상호작용만 제공한다.
 */
export interface LandmarkDefinition extends Point2D {
  readonly id: string;
  readonly kind: LandmarkKind;
}

export const LANDMARK_DEFINITIONS: readonly LandmarkDefinition[] = [
  { id: "chest-north", kind: "chest", ...tileCenter(24, 7) },
  { id: "ore-east", kind: "ore", ...tileCenter(39, 11) },
  { id: "statue-south", kind: "statue", ...tileCenter(20, 39) },
  { id: "chest-west", kind: "chest", ...tileCenter(11, 40) },
  { id: "ore-south-east", kind: "ore", ...tileCenter(30, 35) }
];

/**
 * 소품이 놓일 자리(발밑 기준점).
 *
 * 2×2 블록의 아래쪽 가운데다. 스프라이트를 anchor (0.5, 1) 로 여기에 걸면
 * 블록을 정확히 덮고, 깊이 정렬도 이 y 로 하면 된다.
 */
export function propAnchor(placement: PropPlacement): Point2D {
  return {
    x: (placement.col + 1) * CONFIG.TILE,
    y: (placement.row + 2) * CONFIG.TILE
  };
}

/** 소품이 전부 2×2 벽 블록 위에 있는가. 어긋나면 즉시 죽는다. */
export function assertPropsOnWalls(): void {
  for (const placement of PROPS) {
    const { art, col, row } = placement;
    for (const [dc, dr] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1]
    ] as const) {
      if (COLLISION[row + dr]?.[col + dc] !== 1) {
        const center = tileCenter(col + dc, row + dr);
        throw new Error(
          `소품 "${art}" (${col}, ${row}) 의 타일 (${col + dc}, ${row + dr})` +
            ` [px ${center.x}, ${center.y}] 이 벽이 아닙니다.`
        );
      }
    }
  }
}
