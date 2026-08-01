import {
  Application,
  Container,
  RenderTexture,
  Sprite,
  TextureSource
} from "pixi.js";
import { CONFIG } from "@ember/shared";

/**
 * 픽셀 퍼펙트 파이프라인. Phase 0 에서 확정하고 이후 건드리지 않는다.
 *
 *   1. 월드를 320×180 저해상도 타깃에 그린다
 *   2. 그 한 장을 **정수 배율**로만 확대해 화면에 붙인다 (2.5배 같은 건 없다)
 *   3. 모든 텍스처 필터는 NEAREST
 *
 * 논리 좌표를 반올림하는 것이 아니라 **그리기 직전에만** 반올림한다는 점이
 * 핵심이다. 물리에 반올림을 넣으면 느린 이동이 아예 멈추거나 계단처럼 튄다.
 */
export class PixelStage {
  readonly app = new Application();
  /** 카메라를 따라 움직이는 월드. 화면이 아니라 저해상도 타깃에 그려진다. */
  readonly world = new Container();

  private lowRes: RenderTexture | undefined;
  private screenSprite: Sprite | undefined;

  /** 현재 정수 확대 배율. DOM 이름표가 좌표를 맞추는 데 쓴다. */
  scale = 1;
  /** 레터박스 여백. 화면 좌표 = 월드 좌표 * scale + offset. */
  offsetX = 0;
  offsetY = 0;

  async init(host: HTMLElement): Promise<void> {
    // 텍스처를 하나라도 만들기 전에 못을 박는다.
    TextureSource.defaultOptions.scaleMode = "nearest";

    await this.app.init({
      background: 0x07080c,
      antialias: false,
      resizeTo: host,
      // DPR 을 정수로 내림해 쓰면 기기 픽셀 단위에서도 배율이 정수로 유지된다.
      // (scale × resolution 이 정수이므로)
      resolution: Math.max(1, Math.floor(window.devicePixelRatio || 1)),
      autoDensity: true
    });

    host.appendChild(this.app.canvas);
    this.app.canvas.classList.add("game-canvas");

    this.lowRes = RenderTexture.create({
      width: CONFIG.RENDER_W,
      height: CONFIG.RENDER_H,
      scaleMode: "nearest",
      resolution: 1
    });
    this.screenSprite = new Sprite(this.lowRes);
    this.app.stage.addChild(this.screenSprite);

    // 동적 개체를 발밑(y) 기준으로 정렬한다. 캐릭터가 벽 앞뒤로 오간다.
    this.world.sortableChildren = true;

    this.layout();
  }

  /**
   * 화면 크기에 맞는 최대 정수 배율을 잡고 가운데 정렬한다.
   *
   * 매 프레임 부른다 — 산술 몇 줄이라 비용이 없고, 리사이즈 이벤트를 놓쳐
   * 배율이 어긋난 채로 도는 것보다 낫다.
   */
  private layout(): void {
    const sprite = this.screenSprite;
    if (!sprite) {
      return;
    }

    const { width, height } = this.app.screen;
    const scale = Math.max(
      1,
      Math.floor(Math.min(width / CONFIG.RENDER_W, height / CONFIG.RENDER_H))
    );

    this.scale = scale;
    this.offsetX = Math.floor((width - CONFIG.RENDER_W * scale) / 2);
    this.offsetY = Math.floor((height - CONFIG.RENDER_H * scale) / 2);

    sprite.scale.set(scale);
    sprite.position.set(this.offsetX, this.offsetY);
  }

  /** 저해상도 타깃. 검증에서 픽셀을 직접 읽을 때 쓴다. */
  get target(): RenderTexture | undefined {
    return this.lowRes;
  }

  /**
   * 월드를 저해상도 타깃에 그린다.
   *
   * Application 자신의 렌더(스테이지 → 화면)는 ticker 의 LOW 우선순위에서 돈다.
   * 이 함수는 HIGH 우선순위에서 불려 항상 먼저 실행된다.
   */
  renderWorld(): void {
    if (!this.lowRes) {
      return;
    }
    this.layout();
    this.app.renderer.render({
      container: this.world,
      target: this.lowRes,
      clear: true
    });
  }
}
