import { Graphics, Rectangle, Texture, type Renderer } from "pixi.js";
import { COLLISION, CONFIG, MAP_ROWS } from "@ember/shared";

/**
 * 코드로 그리는 텍스처.
 *
 * 캐릭터·화톳불·소품은 이제 실제 에셋이다(`artAssets.ts`). 여기 남은 것은
 * **지형 타일과 디버그 오버레이**뿐이다 — AetherAI 무료 카탈로그에 타일셋
 * 카테고리가 없어서 아직 대체할 것이 없다.
 */

const PALETTE = {
  floorA: 0x2b3327,
  floorB: 0x27301f,
  wall: 0x4a4038,
  wallTop: 0x6d5d4d,
  collision: 0xff2f4a
} as const;

/** Graphics 를 텍스처로 굽는다. 매 프레임 도형을 다시 그리지 않기 위해서다. */
function bake(renderer: Renderer, g: Graphics, w: number, h: number): Texture {
  const texture = renderer.generateTexture({
    target: g,
    resolution: 1,
    antialias: false,
    frame: new Rectangle(0, 0, w, h)
  });
  // 확대할 때 이웃 픽셀과 섞이면 그 순간 픽셀 아트가 아니게 된다.
  texture.source.scaleMode = "nearest";
  g.destroy();
  return texture;
}

/**
 * 맵 전체(768×768)를 한 장으로 굽는다.
 *
 * 2304개의 사각형을 매 프레임 그리는 대신 스프라이트 하나로 만든다.
 */
function bakeTilemap(renderer: Renderer): Texture {
  const g = new Graphics();
  const size = CONFIG.TILE;

  MAP_ROWS.forEach((row, rowIndex) => {
    Array.from(row).forEach((cell, colIndex) => {
      const x = colIndex * size;
      const y = rowIndex * size;
      if (cell === "#") {
        g.rect(x, y, size, size).fill(PALETTE.wall);
        // 윗면 1px 만 밝게. 이것만으로 벽에 두께가 생겨 보인다.
        g.rect(x, y, size, 1).fill(PALETTE.wallTop);
        return;
      }
      // 체커보드로 아주 옅게 흔든다. 격자가 읽히면 거리 감각이 생긴다.
      const shade = (colIndex + rowIndex) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
      g.rect(x, y, size, size).fill(shade);
    });
  });

  return bake(renderer, g, CONFIG.MAP_W * size, CONFIG.MAP_H * size);
}

/** 충돌 레이어 오버레이. 판정이 쓰는 COLLISION 배열을 그대로 그린다. */
function bakeCollisionOverlay(renderer: Renderer): Texture {
  const g = new Graphics();
  const size = CONFIG.TILE;

  COLLISION.forEach((row, rowIndex) => {
    row.forEach((cell, colIndex) => {
      if (cell === 0) {
        return;
      }
      g.rect(colIndex * size, rowIndex * size, size, size).fill({
        color: PALETTE.collision,
        alpha: 0.32
      });
    });
  });

  return bake(renderer, g, CONFIG.MAP_W * size, CONFIG.MAP_H * size);
}

export interface GameTextures {
  tilemap: Texture;
  collision: Texture;
}

export function createTextures(renderer: Renderer): GameTextures {
  return {
    tilemap: bakeTilemap(renderer),
    collision: bakeCollisionOverlay(renderer)
  };
}

export const DEBUG_COLOR = PALETTE.collision;
