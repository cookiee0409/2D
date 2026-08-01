import type { Point2D } from "@ember/shared";

/** 지면 좌표에서 이 만큼 위에 이름표 바닥이 온다(월드 픽셀). */
const LIFT = 12;

/**
 * 머리 위 이름표.
 *
 * 캔버스가 아니라 DOM 이다. 320×180 안에 한글을 그리려면 한글 픽셀 폰트가
 * 필요한데 5×7 비트맵으로는 사실상 불가능하다. 최대 6명이라 div 6개는 공짜다.
 */
export class Nameplates {
  private readonly plates = new Map<string, HTMLElement>();

  constructor(private readonly layer: HTMLElement) {}

  add(id: string, nickname: string, local: boolean): void {
    const existing = this.plates.get(id);
    if (existing) {
      existing.textContent = nickname;
      return;
    }

    const element = document.createElement("div");
    element.className = local ? "nameplate is-local" : "nameplate";
    // textContent 로 넣으므로 "<script>" 는 그냥 여덟 글자다. 태그를 지우는
    // 정규식 필터를 만들면 우회 가능한 구멍을 하나 더 만드는 셈이다.
    element.textContent = nickname;
    this.layer.appendChild(element);
    this.plates.set(id, element);
  }

  remove(id: string): void {
    this.plates.get(id)?.remove();
    this.plates.delete(id);
  }

  clear(): void {
    for (const element of this.plates.values()) {
      element.remove();
    }
    this.plates.clear();
  }

  /** 월드 좌표를 화면 좌표로 옮긴다. 여기도 정수로 스냅해야 글자가 떨지 않는다. */
  place(
    id: string,
    world: Point2D,
    camera: Point2D,
    scale: number,
    offsetX: number,
    offsetY: number
  ): void {
    const element = this.plates.get(id);
    if (!element) {
      return;
    }
    const x = Math.round((world.x - camera.x) * scale + offsetX);
    const y = Math.round((world.y - LIFT - camera.y) * scale + offsetY);
    element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }
}
