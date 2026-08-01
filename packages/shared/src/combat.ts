import { CONFIG } from "./constants";
import type { Facing, Point2D } from "./types";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 공격 히트박스. facing 방향으로 뻗은 **축 정렬 사각형**이다.
 *
 * 부채꼴보다 계산이 싸고 32px 스프라이트에서는 차이가 눈에 띄지 않는다.
 *
 * 이 함수를 클라와 서버가 함께 쓴다. 서버는 판정에, 클라는 스윙 이펙트를 그리는
 * 데 쓴다 — 보이는 범위와 맞는 범위가 어긋나면 "분명 맞았는데 안 맞았다"가 된다.
 */
export function attackBox(p: Point2D, facing: Facing): Rect {
  const reach = CONFIG.ATTACK_REACH;
  const half = CONFIG.ATTACK_HALF_WIDTH;
  switch (facing) {
    case "up":
      return { x: p.x - half, y: p.y - reach, w: half * 2, h: reach };
    case "down":
      return { x: p.x - half, y: p.y, w: half * 2, h: reach };
    case "left":
      return { x: p.x - reach, y: p.y - half, w: reach, h: half * 2 };
    case "right":
      return { x: p.x, y: p.y - half, w: reach, h: half * 2 };
  }
}

/** 사각형과 원이 겹치는가. 사각형 위에서 원 중심에 가장 가까운 점을 잡아 잰다. */
export function rectHitsCircle(rect: Rect, center: Point2D, r: number): boolean {
  const nearestX = Math.max(rect.x, Math.min(center.x, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(center.y, rect.y + rect.h));
  return Math.hypot(center.x - nearestX, center.y - nearestY) <= r;
}
