import { CONFIG, type Point2D } from "@ember/shared";

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * 플레이어를 따라가는 직교 카메라.
 *
 * **위치를 반드시 정수로 스냅한다.** 카메라가 소수면 화면 전체가 반 픽셀 밀려
 * 흐려진다 — 개체 하나가 아니라 전부가.
 *
 * 맵 경계 밖을 비추지 않도록 잘라내므로 화면 밖 빈 공간이 보이지 않는다.
 */
export class Camera {
  x = 0;
  y = 0;

  follow(target: Point2D): void {
    const maxX = CONFIG.MAP_W * CONFIG.TILE - CONFIG.RENDER_W;
    const maxY = CONFIG.MAP_H * CONFIG.TILE - CONFIG.RENDER_H;

    this.x = clamp(Math.round(target.x - CONFIG.RENDER_W / 2), 0, Math.max(0, maxX));
    this.y = clamp(Math.round(target.y - CONFIG.RENDER_H / 2), 0, Math.max(0, maxY));
  }
}
