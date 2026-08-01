import type { Room } from "@colyseus/sdk";
import type { GameState } from "@ember/shared";
import type { LocalPlayerController } from "./player/LocalPlayerController";
import type { Camera } from "./render/Camera";
import type { PixelStage } from "./render/PixelStage";

export interface DebugHandle {
  stage: PixelStage;
  camera: Camera;
  local: LocalPlayerController;
  room: Room<GameState>;
  /**
   * 루프를 손으로 한 프레임 돌린다.
   *
   * 탭이 숨겨져 있으면 requestAnimationFrame 이 멈춰 ticker 가 돌지 않는다.
   * 자동 검증에서 이 함수로 프레임을 강제한다.
   */
  step(frames?: number, msPerFrame?: number): void;
  /** 저해상도 타깃의 픽셀을 읽는다. 렌더가 실제로 일어났는지 확인용. */
  samplePixel(x: number, y: number): Promise<[number, number, number, number]>;
}

/**
 * 개발 중에만 window 에 붙는 손잡이.
 *
 * `import.meta.env.DEV` 로 감싸므로 프로덕션 빌드에서는 통째로 사라진다.
 * 콘솔에서 상태를 들여다보거나 프레임을 손으로 돌릴 때 쓴다.
 */
export function exposeDebugHandle(handle: DebugHandle): void {
  if (!import.meta.env.DEV) {
    return;
  }
  (window as unknown as Record<string, unknown>).__ember = handle;
  console.info("[dev] window.__ember 로 게임 상태를 볼 수 있습니다.");
}
