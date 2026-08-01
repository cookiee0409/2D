import { Sprite } from "pixi.js";
import { CONFIG, type EnemyKind, type EnemyState, type Point2D } from "@ember/shared";
import { applyArt, type ArtSprite } from "../render/artAssets";

/** 피격 깜빡임 길이. 길면 무리 속에서 누가 맞았는지 안 읽힌다. */
const FLASH_MS = 130;

/**
 * 그늘것 하나의 표시.
 *
 * 서버는 15Hz 로만 움직인다. 그 값을 그대로 쓰면 뚝뚝 끊기므로 원격 플레이어와
 * 같은 감쇠 보간을 쓴다.
 */
export class EnemyView {
  readonly sprite = new Sprite();

  private readonly position: Point2D;
  private readonly target: Point2D;
  private flashUntil = 0;
  private readonly baseTint: number;
  private readonly baseScale: number;

  constructor(art: ArtSprite, state: EnemyState) {
    applyArt(this.sprite, art);
    this.position = { x: state.x, y: state.y };
    this.target = { x: state.x, y: state.y };
    const style: Record<EnemyKind, { tint: number; scale: number }> = {
      shade: { tint: 0xffffff, scale: 1 },
      runner: { tint: 0x8ecaff, scale: 0.82 },
      brute: { tint: 0xbe84ff, scale: 1.18 },
      leech: { tint: 0x73dc9a, scale: 0.96 },
      boss: { tint: 0xffa34f, scale: 1.45 }
    };
    const selected = style[state.kind];
    this.baseTint = selected.tint;
    this.baseScale = selected.scale;
    this.sprite.scale.set(this.baseScale);
  }

  sync(state: EnemyState): void {
    this.target.x = state.x;
    this.target.y = state.y;
  }

  hit(): void {
    this.flashUntil = performance.now() + FLASH_MS;
  }

  update(deltaSeconds: number): void {
    const previousX = this.position.x;
    const amount = Math.min(
      1,
      1 - Math.pow(1 - CONFIG.REMOTE_INTERPOLATION, deltaSeconds * 60)
    );
    this.position.x += (this.target.x - this.position.x) * amount;
    this.position.y += (this.target.y - this.position.y) * amount;

    // 에셋은 오른쪽을 본다. 왼쪽으로 갈 때만 뒤집는다.
    if (Math.abs(this.position.x - previousX) > 0.05) {
      this.sprite.scale.x = (this.position.x < previousX ? -1 : 1) * this.baseScale;
    }

    this.sprite.x = Math.round(this.position.x);
    this.sprite.y = Math.round(this.position.y);
    this.sprite.zIndex = Math.round(this.position.y);
    this.sprite.tint = performance.now() < this.flashUntil ? 0xff6666 : this.baseTint;
  }

  destroy(): void {
    this.sprite.destroy();
  }
}
