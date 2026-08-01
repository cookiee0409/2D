import { CONFIG } from "./constants";
import { COLLISION } from "./map";
import type { Point2D } from "./types";

/**
 * 이 파일을 클라와 서버가 **같은 소스로** 쓴다.
 *
 * 클라는 즉시 반응을 만들고(resolveMovement), 서버는 결과를 검증한다(isWalkable).
 * 같은 코드라서 판정이 어긋나지 않는다. 이게 shared 패키지를 두는 가장 큰 이유다.
 */

// 반지름 인자에 `: number` 를 명시하는 이유: CONFIG 가 `as const` 라
// `r = CONFIG.PLAYER_RADIUS` 로 두면 파라미터 타입이 리터럴 `5` 로 굳는다.
// 그러면 다른 반지름(예: 장작 스폰의 TILE/2)을 넘기는 순간 컴파일이 깨진다.
export function isInsideMap(p: Point2D, pad: number = 0): boolean {
  return (
    p.x >= pad &&
    p.y >= pad &&
    p.x <= CONFIG.MAP_W * CONFIG.TILE - pad &&
    p.y <= CONFIG.MAP_H * CONFIG.TILE - pad
  );
}

/**
 * 원형 히트박스가 벽 타일과 겹치는가.
 *
 * 둘레 네 점만 본다 — 반지름이 타일보다 작다는 전제이고(PLAYER_RADIUS 5 < TILE 16),
 * 픽셀 게임에서는 거의 항상 그렇다. 맵 밖은 벽으로 친다(`?? 1`).
 */
export function collidesWithTile(
  p: Point2D,
  r: number = CONFIG.PLAYER_RADIUS
): boolean {
  const points: readonly Point2D[] = [
    { x: p.x - r, y: p.y },
    { x: p.x + r, y: p.y },
    { x: p.x, y: p.y - r },
    { x: p.x, y: p.y + r }
  ];
  return points.some(({ x, y }) => {
    const col = Math.floor(x / CONFIG.TILE);
    const row = Math.floor(y / CONFIG.TILE);
    return (COLLISION[row]?.[col] ?? 1) !== 0;
  });
}

export function isWalkable(p: Point2D, r: number = CONFIG.PLAYER_RADIUS): boolean {
  return isInsideMap(p, r) && !collidesWithTile(p, r);
}

/**
 * 이동을 해석한다. 통째로 못 가면 축을 분리해 갈 수 있는 만큼만 간다.
 *
 * 벽을 따라 미끄러지는 느낌이 여기서 나온다. 이게 없으면 대각선으로 벽에 닿는
 * 순간 캐릭터가 멈춰 서고 조작감이 즉시 나빠진다.
 */
export function resolveMovement(
  current: Point2D,
  delta: Point2D,
  r: number = CONFIG.PLAYER_RADIUS
): Point2D {
  const full = { x: current.x + delta.x, y: current.y + delta.y };
  if (isWalkable(full, r)) {
    return full;
  }

  const xOnly = { x: current.x + delta.x, y: current.y };
  const resolvedX = isWalkable(xOnly, r) ? xOnly.x : current.x;
  const yOnly = { x: resolvedX, y: current.y + delta.y };
  return { x: resolvedX, y: isWalkable(yOnly, r) ? yOnly.y : current.y };
}
