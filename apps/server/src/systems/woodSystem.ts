import {
  CONFIG,
  isWalkable,
  type GameState,
  type Point2D
} from "@ember/shared";

/**
 * 한 자리를 뽑는 데 쓸 최대 시도 횟수.
 *
 * 상한이 없으면 막힌 맵에서 무한루프가 된다. 다 실패하면 그 하나는 그냥 없다 —
 * 게임은 계속된다.
 */
const MAX_ATTEMPTS = 60;

/**
 * 장작이 놓일 자리 하나를 거절 샘플링으로 고른다.
 *
 * `random` 을 인자로 받는 이유는 테스트에서 고정 시드를 넣기 위해서다.
 * 이게 없으면 "벽 안에 안 생긴다"를 검증할 방법이 없다.
 */
export function sampleWoodPosition(
  existing: readonly Point2D[],
  random: () => number = Math.random
): Point2D | undefined {
  const width = CONFIG.MAP_W * CONFIG.TILE;
  const height = CONFIG.MAP_H * CONFIG.TILE;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const candidate = { x: random() * width, y: random() * height };

    // 반지름을 타일 절반으로 잡아 벽에 딱 붙은 자리를 배제한다. 벽에 끼면
    // 플레이어가 GATHER_RADIUS 안으로 못 들어간다.
    if (!isWalkable(candidate, CONFIG.TILE / 2)) {
      continue;
    }
    const fromBonfire = Math.hypot(
      candidate.x - CONFIG.BONFIRE_X,
      candidate.y - CONFIG.BONFIRE_Y
    );
    if (fromBonfire < CONFIG.WOOD_MIN_BONFIRE_DIST) {
      continue;
    }
    const separated = existing.every(
      (p) => Math.hypot(p.x - candidate.x, p.y - candidate.y) >= CONFIG.WOOD_MIN_GAP
    );
    if (!separated) {
      continue;
    }
    return candidate;
  }
  return undefined;
}

/** 맵을 처음 채울 때. 서로 간격을 지키며 count 개를 뽑는다. */
export function createWoodPositions(
  count: number,
  random: () => number = Math.random
): Point2D[] {
  const positions: Point2D[] = [];
  for (let index = 0; index < count; index += 1) {
    const position = sampleWoodPosition(positions, random);
    if (position) {
      positions.push(position);
    }
  }
  return positions;
}

export type InteractResult =
  | { ok: true; kind: "deposit"; amount: number; nickname: string }
  | { ok: true; kind: "gather"; woodId: string }
  | {
      ok: false;
      reason:
        | "cooldown"
        | "missing-player"
        | "empty-handed"
        | "carry-full"
        | "nothing-near";
    };

/**
 * E 키 한 번을 처리한다.
 *
 * 클라가 대상을 정하지 않는다. **서버가 아는 좌표로** 화톳불이 먼저인지 장작이
 * 먼저인지 판단하고, 가장 가까운 노드를 고른다.
 *
 * 노드 삭제와 소지 증가가 한 함수 안에서 연달아 일어난다. Node 는 단일
 * 스레드라 이 사이에 다른 요청이 끼어들 수 없다 — 그래서 락이 필요 없고,
 * 두 명이 동시에 눌러도 먼저 처리된 하나만 이긴다.
 */
export function tryInteract(
  state: GameState,
  sessionId: string,
  now: number,
  lastInteractAt: Map<string, number>
): InteractResult {
  // 쿨다운은 성공 여부와 무관하게 시도 자체를 기록한다. 실패했을 때만 기록을
  // 안 하면 연타로 서버를 두드릴 수 있다.
  const previous = lastInteractAt.get(sessionId) ?? 0;
  if (now - previous < CONFIG.INTERACT_COOLDOWN_MS) {
    return { ok: false, reason: "cooldown" };
  }
  lastInteractAt.set(sessionId, now);

  const player = state.players.get(sessionId);
  if (!player) {
    return { ok: false, reason: "missing-player" };
  }

  const toBonfire = Math.hypot(
    player.x - CONFIG.BONFIRE_X,
    player.y - CONFIG.BONFIRE_Y
  );
  if (toBonfire <= CONFIG.DEPOSIT_RADIUS) {
    if (player.carrying <= 0) {
      return { ok: false, reason: "empty-handed" };
    }
    const amount = player.carrying;
    state.bonfire.fuel = Math.min(
      CONFIG.FUEL_MAX,
      state.bonfire.fuel + amount * (CONFIG.FUEL_PER_WOOD + state.fuelPerWoodBonus)
    );
    player.carrying = 0;
    player.score += amount;
    player.ember = Math.min(CONFIG.EMBER_MAX, player.ember + amount * CONFIG.EMBER_PER_WOOD);
    return { ok: true, kind: "deposit", amount, nickname: player.nickname };
  }

  if (player.carrying >= CONFIG.WOOD_CARRY_MAX) {
    return { ok: false, reason: "carry-full" };
  }

  let bestId: string | undefined;
  let bestDistance: number = CONFIG.GATHER_RADIUS;
  state.woods.forEach((wood, id) => {
    const distance = Math.hypot(player.x - wood.x, player.y - wood.y);
    if (distance <= bestDistance) {
      bestDistance = distance;
      bestId = id;
    }
  });

  if (!bestId) {
    return { ok: false, reason: "nothing-near" };
  }

  // 삭제가 곧 중복 지급 방지다. 이미 남이 가져갔으면 여기 없다.
  state.woods.delete(bestId);
  player.carrying += 1;
  return { ok: true, kind: "gather", woodId: bestId };
}
