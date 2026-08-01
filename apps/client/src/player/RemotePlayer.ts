import {
  CONFIG,
  type Facing,
  type MoveState,
  type PlayerState,
  type Point2D
} from "@ember/shared";
import type { ArtSprite } from "../render/artAssets";
import { PlayerView } from "./PlayerView";

/**
 * 다른 사람의 캐릭터.
 *
 * 서버 상태는 초당 12~20회만 온다. 그 값으로 바로 순간이동시키면 뚝뚝 끊긴다.
 * 목표 좌표를 따로 두고 매 프레임 그쪽으로 감쇠시킨다.
 */
export class RemotePlayer {
  readonly view: PlayerView;

  private readonly position: Point2D;
  private readonly target: Point2D;
  private facing: Facing = "down";
  private moveState: MoveState = "idle";

  constructor(art: ArtSprite, state: PlayerState) {
    this.view = new PlayerView(art);
    this.position = { x: state.x, y: state.y };
    this.target = { x: state.x, y: state.y };
    this.sync(state);
  }

  sync(state: PlayerState): void {
    this.target.x = state.x;
    this.target.y = state.y;
    this.facing = state.facing;
    this.moveState = state.moveState;
  }

  update(deltaSeconds: number): void {
    // 프레임률에 독립적인 감쇠. t*dt 같은 선형식을 쓰면 144Hz 모니터에서
    // 보간이 다르게 보인다. 이 식은 60fps 기준으로 정의한 계수를 어떤
    // 프레임률에서도 같게 만든다.
    const amount = Math.min(
      1,
      1 - Math.pow(1 - CONFIG.REMOTE_INTERPOLATION, deltaSeconds * 60)
    );
    this.position.x += (this.target.x - this.position.x) * amount;
    this.position.y += (this.target.y - this.position.y) * amount;

    this.view.draw(this.position, this.facing, this.moveState, deltaSeconds);
  }

  /** 이름표를 붙일 자리. 보간된 위치를 따라가야 이름만 앞서가지 않는다. */
  get renderPosition(): Point2D {
    return this.position;
  }

  destroy(): void {
    this.view.destroy();
  }
}
