import {
  CONFIG,
  resolveMovement,
  type Facing,
  type MovePayload,
  type MoveState,
  type Point2D
} from "@ember/shared";
import type { InputController } from "./InputController";

/**
 * 내 캐릭터. 서버를 기다리지 않고 즉시 움직인다.
 *
 * 서버는 이 결과를 검증만 하고, 거부해도 되돌려 보내지 않는다. 그래서 정상
 * 플레이라면 화면이 절대 튀지 않는다.
 */
export class LocalPlayerController {
  readonly position: Point2D;
  facing: Facing = "down";
  moveState: MoveState = "idle";

  /** 내 시계 기준 경직 종료 시각. 서버 시각과 비교하지 않는다(시계가 다르다). */
  private stunUntil = 0;

  constructor(start: Point2D) {
    this.position = { x: start.x, y: start.y };
  }

  get stunned(): boolean {
    return performance.now() < this.stunUntil;
  }

  /**
   * 서버가 나를 밀어냈다. 예측한 위치를 버리고 서버 좌표로 맞춘다.
   *
   * 평소에는 서버가 보내는 내 좌표를 무시하지만(왕복 지연만큼 조작이 늦어진다),
   * 넉백은 서버만 아는 사건이라 이때만 예외로 끌려간다.
   */
  applyKnockback(position: Point2D, durationMs: number): void {
    this.position.x = position.x;
    this.position.y = position.y;
    this.stunUntil = performance.now() + durationMs;
    this.moveState = "idle";
  }

  update(input: InputController, deltaSeconds: number): void {
    if (this.stunned) {
      this.moveState = "idle";
      return;
    }

    const h = input.horizontal;
    const v = input.vertical;
    const length = Math.hypot(h, v);

    // 방향키를 놓아도 바라보던 쪽은 유지한다.
    this.facing = input.facing ?? this.facing;

    if (length === 0) {
      this.moveState = "idle";
      return;
    }

    // 대각선이 빨라지지 않도록 정규화한다.
    const running = input.running;
    const speed = running ? CONFIG.RUN_SPEED : CONFIG.WALK_SPEED;
    const distance = speed * deltaSeconds;
    const next = resolveMovement(this.position, {
      x: (h / length) * distance,
      y: (v / length) * distance
    });

    this.position.x = next.x;
    this.position.y = next.y;
    // 벽을 밀고 있어 실제로 못 움직여도 걷는 상태다. 제자리걸음이 맞다.
    this.moveState = running ? "run" : "walk";
  }

  snapshot(): MovePayload {
    return {
      x: this.position.x,
      y: this.position.y,
      facing: this.facing,
      moveState: this.moveState
    };
  }
}
