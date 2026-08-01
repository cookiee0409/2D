import { describe, expect, it } from "vitest";
import {
  CONFIG,
  GameState,
  PlayerState,
  WoodState,
  isWalkable,
  lightRadius
} from "@ember/shared";
import {
  createWoodPositions,
  sampleWoodPosition,
  tryInteract
} from "./woodSystem";

/** 고정 시드 난수. 테스트가 매번 같은 자리를 뽑아야 결과를 믿을 수 있다. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function roomWith(
  player: Partial<{ x: number; y: number; carrying: number }>,
  woods: { id: string; x: number; y: number }[] = []
): { state: GameState; player: PlayerState } {
  const state = new GameState();
  const p = new PlayerState();
  p.sessionId = "s1";
  p.nickname = "tester";
  p.x = player.x ?? CONFIG.BONFIRE_X;
  p.y = player.y ?? CONFIG.BONFIRE_Y;
  p.carrying = player.carrying ?? 0;
  state.players.set("s1", p);
  for (const w of woods) {
    const wood = new WoodState();
    wood.id = w.id;
    wood.x = w.x;
    wood.y = w.y;
    state.woods.set(w.id, wood);
  }
  return { state, player: p };
}

describe("장작 스폰", () => {
  it("벽 안에 생기지 않고 서로 최소 간격을 지킨다", () => {
    const positions = createWoodPositions(CONFIG.WOOD_NODE_COUNT, seeded(12345));
    expect(positions.length).toBe(CONFIG.WOOD_NODE_COUNT);

    for (const p of positions) {
      expect(isWalkable(p, CONFIG.TILE / 2)).toBe(true);
    }
    for (let i = 0; i < positions.length; i += 1) {
      for (let j = i + 1; j < positions.length; j += 1) {
        const gap = Math.hypot(
          positions[i]!.x - positions[j]!.x,
          positions[i]!.y - positions[j]!.y
        );
        expect(gap).toBeGreaterThanOrEqual(CONFIG.WOOD_MIN_GAP);
      }
    }
  });

  it("화톳불 바로 옆에는 생기지 않는다", () => {
    // 왕복이 사라지면 낮 루프가 통째로 무너진다.
    for (const p of createWoodPositions(CONFIG.WOOD_NODE_COUNT, seeded(777))) {
      const d = Math.hypot(p.x - CONFIG.BONFIRE_X, p.y - CONFIG.BONFIRE_Y);
      expect(d).toBeGreaterThanOrEqual(CONFIG.WOOD_MIN_BONFIRE_DIST);
    }
  });

  it("자리를 못 찾으면 무한루프 대신 undefined 를 돌려준다", () => {
    // 항상 (0,0) 근처를 뽑는 난수 → 테두리 벽이라 전부 거절된다.
    expect(sampleWoodPosition([], () => 0)).toBeUndefined();
  });
});

describe("상호작용 판정", () => {
  const near = { x: CONFIG.BONFIRE_X + 200, y: CONFIG.BONFIRE_Y };

  it("사거리 안의 장작을 줍고, 같은 것을 두 번 주지 않는다", () => {
    const { state, player } = roomWith({ x: near.x, y: near.y }, [
      { id: "w1", x: near.x + 5, y: near.y }
    ]);
    const seen = new Map<string, number>();

    expect(tryInteract(state, "s1", 1_000, seen)).toEqual({
      ok: true,
      kind: "gather",
      woodId: "w1"
    });
    expect(player.carrying).toBe(1);
    expect(state.woods.size).toBe(0);

    // 두 번째 시도는 이미 사라진 뒤라 아무것도 없다 = 중복 지급 없음.
    expect(tryInteract(state, "s1", 2_000, seen)).toEqual({
      ok: false,
      reason: "nothing-near"
    });
    expect(player.carrying).toBe(1);
  });

  it("사거리 밖의 장작은 줍지 못한다", () => {
    const { state, player } = roomWith({ x: near.x, y: near.y }, [
      { id: "w1", x: near.x + CONFIG.GATHER_RADIUS + 4, y: near.y }
    ]);
    expect(tryInteract(state, "s1", 1_000, new Map())).toEqual({
      ok: false,
      reason: "nothing-near"
    });
    expect(player.carrying).toBe(0);
    expect(state.woods.size).toBe(1);
  });

  it("만재면 더 줍지 않는다", () => {
    const { state } = roomWith(
      { x: near.x, y: near.y, carrying: CONFIG.WOOD_CARRY_MAX },
      [{ id: "w1", x: near.x + 5, y: near.y }]
    );
    expect(tryInteract(state, "s1", 1_000, new Map())).toEqual({
      ok: false,
      reason: "carry-full"
    });
    expect(state.woods.size).toBe(1);
  });

  it("쿨다운 안에 다시 누르면 거부하되 시도는 기록한다", () => {
    const { state } = roomWith({ x: near.x, y: near.y }, [
      { id: "w1", x: near.x + 5, y: near.y },
      { id: "w2", x: near.x - 5, y: near.y }
    ]);
    const seen = new Map<string, number>();

    expect(tryInteract(state, "s1", 1_000, seen).ok).toBe(true);
    expect(tryInteract(state, "s1", 1_050, seen)).toEqual({
      ok: false,
      reason: "cooldown"
    });
    expect(state.woods.size).toBe(1);
  });

  it("화톳불 옆에서는 지고 있던 장작을 전부 넣는다", () => {
    const { state, player } = roomWith({ carrying: 3 });
    state.bonfire.fuel = 10;

    expect(tryInteract(state, "s1", 1_000, new Map())).toEqual({
      ok: true,
      kind: "deposit",
      amount: 3,
      nickname: "tester"
    });
    expect(state.bonfire.fuel).toBe(10 + 3 * CONFIG.FUEL_PER_WOOD);
    expect(player.carrying).toBe(0);
    expect(player.score).toBe(3);
  });

  it("연료는 상한을 넘지 않는다", () => {
    const { state } = roomWith({ carrying: CONFIG.WOOD_CARRY_MAX });
    state.bonfire.fuel = CONFIG.FUEL_MAX - 1;
    tryInteract(state, "s1", 1_000, new Map());
    expect(state.bonfire.fuel).toBe(CONFIG.FUEL_MAX);
  });

  it("빈손으로 화톳불에 가면 아무 일도 없다", () => {
    const { state } = roomWith({ carrying: 0 });
    expect(tryInteract(state, "s1", 1_000, new Map())).toEqual({
      ok: false,
      reason: "empty-handed"
    });
  });
});

describe("불빛 반경", () => {
  it("연료 0 과 가득에서 상수와 맞고, 그 사이는 단조 증가한다", () => {
    expect(lightRadius(0)).toBe(CONFIG.LIGHT_RADIUS_MIN);
    expect(lightRadius(CONFIG.FUEL_MAX)).toBe(CONFIG.LIGHT_RADIUS_MAX);
    // 범위 밖 입력도 잘라 낸다 — NaN 이나 음수가 화면에 새면 안 된다.
    expect(lightRadius(-50)).toBe(CONFIG.LIGHT_RADIUS_MIN);
    expect(lightRadius(CONFIG.FUEL_MAX * 3)).toBe(CONFIG.LIGHT_RADIUS_MAX);

    let previous = -1;
    for (let fuel = 0; fuel <= CONFIG.FUEL_MAX; fuel += 10) {
      const r = lightRadius(fuel);
      expect(r).toBeGreaterThan(previous);
      previous = r;
    }
  });
});
