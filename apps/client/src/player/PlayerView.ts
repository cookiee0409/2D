import { Sprite } from "pixi.js";
import type { Facing, MoveState, Point2D } from "@ember/shared";
import { applyArt, type ArtSprite } from "../render/artAssets";

/** 1px 위아래로 흔드는 임시 걷기 표현. 프레임 애니메이션은 확장 A. */
const BOB_PERIOD = { idle: 0, walk: 0.28, run: 0.18 } as const;

/**
 * 플레이어 한 명의 표시.
 *
 * ⚠️ 에셋은 **정면 포즈 한 장뿐**이다. AetherAI 무료 카탈로그의 캐릭터는 낱장
 * 이미지라 방향별·프레임별 시트가 없다. 그래서 좌우는 스프라이트를 뒤집어
 * 표현하고, 위/아래는 같은 그림을 쓴다. 진짜 4방향은 시트를 구하거나 만들어야
 * 한다(확장 A).
 *
 * 논리 좌표는 소수 그대로 두고 **여기서, 그리기 직전에만** 정수로 스냅한다.
 */
export class PlayerView {
  readonly sprite = new Sprite();
  private bobTime = 0;

  constructor(art: ArtSprite) {
    applyArt(this.sprite, art);
  }

  draw(
    position: Point2D,
    facing: Facing,
    moveState: MoveState,
    deltaSeconds: number
  ): void {
    // 프레임 진행을 시간으로 누적한다. frameIndex++ 를 매 프레임 하면 재생
    // 속도가 모니터 주사율에 묶인다.
    const period = BOB_PERIOD[moveState];
    if (period === 0) {
      this.bobTime = 0;
    } else {
      this.bobTime = (this.bobTime + deltaSeconds) % (period * 2);
    }
    const bob = period > 0 && this.bobTime < period ? -1 : 0;

    // 왼쪽을 볼 때만 뒤집는다. 방향이 바뀌는 것이 눈에 보이면 충분하다.
    this.sprite.scale.x = facing === "left" ? -1 : 1;
    this.sprite.x = Math.round(position.x);
    this.sprite.y = Math.round(position.y) + bob;
    // 발밑 기준 깊이 정렬. 흔들림(bob)은 제외해야 정렬이 떨지 않는다.
    this.sprite.zIndex = Math.round(position.y);
  }

  destroy(): void {
    this.sprite.destroy();
  }
}
