import { Assets, RenderTexture, Sprite, Texture, type Renderer } from "pixi.js";
import { PROP_ART_KEYS } from "@ember/shared";

/**
 * AetherAI 무료 에셋 로더.
 *
 * 원본 PNG 는 **32×32 픽셀 아트를 정확히 16배 확대한 512×512** 다.
 * 그걸 화면에서 1/16 로 줄여 그리면 스프라이트가 정수 위치에 놓이지 않는 순간
 * 블록 경계에서 이웃 색이 섞인다. 그래서 **불러오자마자 한 번** 32×32 렌더
 * 타깃에 NEAREST 로 되돌려 굽고, 그 뒤로는 원본 크기 텍스처만 쓴다.
 *
 * 빌드 단계나 이미지 라이브러리를 추가하는 대신 이 방법을 택했다. 저장소에는
 * 손대지 않은 원본이 그대로 들어가고(라이선스상 안전), 축소 규칙은 여기 한 곳에만 있다.
 */

/** 원본이 확대된 배수. 512 / 32. */
const SOURCE_SCALE = 16;
/** 실제로 쓰는 크기. 타일(16px) 두 칸. */
export const ART_SIZE = 32;

/** 플레이어. 전신 정면 포즈만 골랐다(카탈로그에는 흉상이 절반쯤 섞여 있다). */
export const HERO_KEYS = [
  "hero-0",
  "hero-1",
  "hero-2",
  "hero-3",
  "hero-4",
  "hero-5"
] as const;

/** 화톳불과 맵 소품. */
export const SCENERY_KEYS = [
  "brazier",
  "log",
  "shade",
  "tent",
  "chest",
  "pillar",
  "mosslog",
  "urn",
  "statue",
  "pelt",
  "church",
  "dome",
  "windmill",
  "ore"
] as const;

export const ART_KEYS = [...HERO_KEYS, ...SCENERY_KEYS] as const;

export type HeroKey = (typeof HERO_KEYS)[number];
export type ArtKey = (typeof ART_KEYS)[number];

/**
 * shared 가 선언한 소품 이름을 여기서 전부 불러오는가.
 *
 * 하나라도 빠지면 이 줄이 컴파일에 실패한다. 소품이 조용히 사라지는 것보다
 * 빌드가 깨지는 편이 낫다.
 */
const _propsAreLoaded: readonly ArtKey[] = PROP_ART_KEYS;
void _propsAreLoaded;

/**
 * 구워 낸 스프라이트 한 장.
 *
 * 32×32 캔버스 안에서 그림이 차지하는 위치가 에셋마다 다르다. 그냥 아래쪽
 * 가운데에 앵커를 두면 캔버스 여백만큼 **공중에 뜨거나 땅에 박힌다.**
 * 그래서 알파 경계 상자를 재서 "발밑"을 계산해 둔다.
 */
export interface ArtSprite {
  texture: Texture;
  /** anchor 에 그대로 넣는 값(0~1). 그림의 아래쪽 가운데를 가리킨다. */
  anchorX: number;
  anchorY: number;
  /** 그림이 실제로 차지하는 픽셀 크기. 배치 검증에 쓴다. */
  width: number;
  height: number;
}

async function bake(renderer: Renderer, key: ArtKey): Promise<ArtSprite> {
  const url = `/art/${key}.png`;
  const source = await Assets.load<Texture>(url);
  source.source.scaleMode = "nearest";
  // 밉맵이 생기면 축소할 때 GPU 가 더 작은 레벨을 섞어 쓴다. NEAREST 를 켜 둔
  // 의미가 없어진다.
  source.source.autoGenerateMipmaps = false;

  if (source.width !== ART_SIZE * SOURCE_SCALE) {
    throw new Error(
      `${key}.png 의 폭이 ${source.width} 입니다. ` +
        `${ART_SIZE * SOURCE_SCALE} 를 기대했습니다 — 축소 배수를 확인하세요.`
    );
  }

  const texture = RenderTexture.create({
    width: ART_SIZE,
    height: ART_SIZE,
    scaleMode: "nearest",
    resolution: 1
  });

  const sprite = new Sprite(source);
  sprite.scale.set(1 / SOURCE_SCALE);
  renderer.render({ container: sprite, target: texture, clear: true });
  sprite.destroy();
  // 원본 512×512 는 이제 필요 없다. 18장이면 18MB 다.
  Assets.unload(url);

  const { pixels } = await renderer.extract.pixels(texture);
  let top = ART_SIZE;
  let bottom = -1;
  let left = ART_SIZE;
  let right = -1;
  for (let y = 0; y < ART_SIZE; y += 1) {
    for (let x = 0; x < ART_SIZE; x += 1) {
      // 알파 40 미만은 외곽 잔털로 보고 무시한다.
      if ((pixels[(y * ART_SIZE + x) * 4 + 3] ?? 0) < 40) {
        continue;
      }
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  }
  if (bottom < 0) {
    throw new Error(`${key}.png 가 비어 있습니다.`);
  }

  return {
    texture,
    anchorX: (left + right + 1) / 2 / ART_SIZE,
    anchorY: (bottom + 1) / ART_SIZE,
    width: right - left + 1,
    height: bottom - top + 1
  };
}

export type ArtSet = Readonly<Record<ArtKey, ArtSprite>>;

export async function loadArt(renderer: Renderer): Promise<ArtSet> {
  const baked = await Promise.all(
    ART_KEYS.map(async (key) => [key, await bake(renderer, key)] as const)
  );
  return Object.fromEntries(baked) as ArtSet;
}

/** 스프라이트에 텍스처와 발밑 앵커를 함께 건다. */
export function applyArt(sprite: Sprite, art: ArtSprite): void {
  sprite.texture = art.texture;
  sprite.anchor.set(art.anchorX, art.anchorY);
}

/**
 * 세션 ID 로 캐릭터를 고른다.
 *
 * 서버가 정해 주지 않아도 모든 클라이언트가 **같은 사람에게 같은 외형**을 준다.
 * 순수 함수라 동기화가 필요 없다.
 */
export function heroForSession(sessionId: string): HeroKey {
  let hash = 0;
  for (let index = 0; index < sessionId.length; index += 1) {
    hash = (hash * 31 + sessionId.charCodeAt(index)) >>> 0;
  }
  return HERO_KEYS[hash % HERO_KEYS.length]!;
}
