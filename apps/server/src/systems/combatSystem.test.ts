import { describe, expect, it } from "vitest";
import {
  CONFIG,
  EnemyState,
  GameState,
  PlayerState,
  StructureState,
  attackBox,
  tileCenter,
  type Facing
} from "@ember/shared";
import { tryAttack } from "./combatSystem";
import { updateEnemies, sampleSpawnPoint, waveSize } from "./enemySystem";

/** 화톳불 주변 빈 터 한가운데. 벽 때문에 넉백이 막히지 않는 자리다. */
const OPEN = tileCenter(24, 26);

function room(
  player: Partial<{ x: number; y: number; facing: Facing; stunnedUntil: number }>,
  enemies: { id: string; x: number; y: number; hp?: number }[] = []
): { state: GameState; player: PlayerState } {
  const state = new GameState();
  state.bonfire.hp = CONFIG.BONFIRE_MAX_HP;
  state.bonfire.fuel = 0;

  const p = new PlayerState();
  p.sessionId = "s1";
  p.nickname = "tester";
  p.x = player.x ?? OPEN.x;
  p.y = player.y ?? OPEN.y;
  p.facing = player.facing ?? "right";
  p.stunnedUntil = player.stunnedUntil ?? 0;
  state.players.set("s1", p);

  for (const e of enemies) {
    const enemy = new EnemyState();
    enemy.id = e.id;
    enemy.x = e.x;
    enemy.y = e.y;
    enemy.hp = e.hp ?? CONFIG.ENEMY_HP;
    state.enemies.set(e.id, enemy);
  }
  return { state, player: p };
}

describe("공격 히트박스", () => {
  it("facing 방향으로만 뻗는다", () => {
    const p = { x: 100, y: 100 };
    const reach = CONFIG.ATTACK_REACH;
    const half = CONFIG.ATTACK_HALF_WIDTH;

    expect(attackBox(p, "right")).toEqual({ x: 100, y: 100 - half, w: reach, h: half * 2 });
    expect(attackBox(p, "left")).toEqual({ x: 100 - reach, y: 100 - half, w: reach, h: half * 2 });
    expect(attackBox(p, "down")).toEqual({ x: 100 - half, y: 100, w: half * 2, h: reach });
    expect(attackBox(p, "up")).toEqual({ x: 100 - half, y: 100 - reach, w: half * 2, h: reach });
  });

  it("네 방향 모두, 앞의 적만 맞고 뒤의 적은 안 맞는다", () => {
    const offsets: Record<Facing, { x: number; y: number }> = {
      right: { x: 12, y: 0 },
      left: { x: -12, y: 0 },
      down: { x: 0, y: 12 },
      up: { x: 0, y: -12 }
    };

    for (const facing of ["up", "down", "left", "right"] as Facing[]) {
      const front = offsets[facing];
      const { state } = room({ facing }, [
        { id: "front", x: OPEN.x + front.x, y: OPEN.y + front.y },
        { id: "back", x: OPEN.x - front.x, y: OPEN.y - front.y }
      ]);
      const result = tryAttack(state, "s1", 1_000, new Map());
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.hits.map((h) => h.enemyId)).toEqual(["front"]);
      expect(state.enemies.get("back")!.hp).toBe(CONFIG.ENEMY_HP);
    }
  });

  it("사거리 밖은 안 맞는다", () => {
    const { state } = room({ facing: "right" }, [
      { id: "far", x: OPEN.x + CONFIG.ATTACK_REACH + CONFIG.ENEMY_RADIUS + 2, y: OPEN.y }
    ]);
    const result = tryAttack(state, "s1", 1_000, new Map());
    expect(result.ok && result.hits).toEqual([]);
  });
});

describe("공격 처리", () => {
  it("세 대에 죽고 점수가 오른다", () => {
    const { state, player } = room({ facing: "right" }, [
      { id: "e1", x: OPEN.x + 12, y: OPEN.y }
    ]);
    const seen = new Map<string, number>();
    let now = 1_000;

    for (let i = 0; i < CONFIG.ENEMY_HP; i += 1) {
      const enemy = state.enemies.get("e1");
      if (enemy) {
        // 넉백으로 멀어지므로 사거리 안으로 다시 붙여 놓는다.
        enemy.x = player.x + 12;
        enemy.y = player.y;
      }
      tryAttack(state, "s1", now, seen);
      now += CONFIG.ATTACK_COOLDOWN_MS;
    }

    expect(state.enemies.size).toBe(0);
    expect(player.score).toBe(1);
  });

  it("맞은 적은 뒤로 밀린다", () => {
    const { state } = room({ facing: "right" }, [
      { id: "e1", x: OPEN.x + 12, y: OPEN.y }
    ]);
    tryAttack(state, "s1", 1_000, new Map());
    expect(state.enemies.get("e1")!.x).toBeGreaterThan(OPEN.x + 12);
  });

  it("쿨다운 안에는 다시 못 친다", () => {
    const { state } = room({ facing: "right" }, [
      { id: "e1", x: OPEN.x + 12, y: OPEN.y }
    ]);
    const seen = new Map<string, number>();
    expect(tryAttack(state, "s1", 1_000, seen).ok).toBe(true);
    expect(tryAttack(state, "s1", 1_100, seen)).toEqual({
      ok: false,
      reason: "cooldown"
    });
    expect(state.enemies.get("e1")!.hp).toBe(CONFIG.ENEMY_HP - CONFIG.ATTACK_DAMAGE);
  });

  it("경직 중에는 못 친다", () => {
    const { state } = room({ facing: "right", stunnedUntil: 5_000 }, [
      { id: "e1", x: OPEN.x + 12, y: OPEN.y }
    ]);
    expect(tryAttack(state, "s1", 1_000, new Map())).toEqual({
      ok: false,
      reason: "stunned"
    });
    expect(state.enemies.get("e1")!.hp).toBe(CONFIG.ENEMY_HP);
  });
});

describe("웨이브 규모", () => {
  it("밤과 인원에 따라 늘고 상한에서 멈춘다", () => {
    expect(waveSize(1, 1)).toBe(6);
    expect(waveSize(3, 4)).toBe(16);
    expect(waveSize(50, 6)).toBe(CONFIG.MAX_ENEMIES);
    // 상한은 상태 브로드캐스트 비용의 상한이기도 하다.
    expect(waveSize(999, 999)).toBe(CONFIG.MAX_ENEMIES);
  });
});

describe("적 시뮬레이션", () => {
  it("가시 덫은 지나가는 적을 서버에서 처치하고 충전량을 줄인다", () => {
    const { state } = room({}, [{ id: "trapped", x: CONFIG.BONFIRE_X + 52, y: CONFIG.BONFIRE_Y }]);
    const trap = new StructureState();
    trap.id = "east";
    trap.kind = "trap";
    trap.x = CONFIG.BONFIRE_X + 52;
    trap.y = CONFIG.BONFIRE_Y;
    trap.charges = 1;
    state.structures.set(trap.id, trap);

    const result = updateEnemies(state, 0, 0);
    expect(result.killed).toEqual(["trapped"]);
    expect(state.enemies.size).toBe(0);
    expect(state.structures.size).toBe(0);
  });

  it("질주귀는 기본 그늘것보다 빠르다", () => {
    const { state } = room({}, [{ id: "runner", x: CONFIG.BONFIRE_X, y: CONFIG.BONFIRE_Y - 200 }]);
    state.enemies.get("runner")!.kind = "runner";
    const before = state.enemies.get("runner")!.y;
    updateEnemies(state, 1, 0);
    expect(state.enemies.get("runner")!.y - before).toBeCloseTo(
      CONFIG.ENEMY_STATS.runner.speed,
      0
    );
  });

  it("스폰 지점은 걸을 수 있는 자리다", () => {
    let seed = 42;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 40; i += 1) {
      const point = sampleSpawnPoint(random);
      if (point) {
        expect(
          Math.min(point.x, point.y, 768 - point.x, 768 - point.y)
        ).toBeLessThanOrEqual(CONFIG.TILE * 2);
      }
    }
  });

  it("화톳불을 향해 다가간다", () => {
    const { state } = room({}, [{ id: "e1", x: CONFIG.BONFIRE_X, y: CONFIG.BONFIRE_Y - 200 }]);
    const before = state.enemies.get("e1")!.y;
    updateEnemies(state, 1, 0);
    const after = state.enemies.get("e1")!.y;
    expect(after).toBeGreaterThan(before);
    expect(after - before).toBeCloseTo(CONFIG.ENEMY_SPEED, 0);
  });

  it("화톳불에 닿으면 사라지고 HP 를 깎는다", () => {
    const { state } = room({}, [
      { id: "e1", x: CONFIG.BONFIRE_X + 4, y: CONFIG.BONFIRE_Y }
    ]);
    const result = updateEnemies(state, 0.1, 0);
    expect(result.reached).toBe(1);
    expect(state.enemies.size).toBe(0);
    expect(state.bonfire.hp).toBe(CONFIG.BONFIRE_MAX_HP - CONFIG.ENEMY_BONFIRE_DAMAGE);
  });

  /**
   * 기획서 §7.1 의 핵심 검산. 이게 깨지면 연료가 무의미해진다.
   *
   * 화톳불 **남쪽**에서 접근한다. 북쪽은 행 17 의 가로 벽에 막혀 적이 아예
   * 출발하지 못한다(그 경우를 재는 테스트가 아니다 — 아래 "갇힌 적" 참조).
   */
  it("불빛만으로는 적을 못 막는다", () => {
    const start = { x: CONFIG.BONFIRE_X, y: CONFIG.BONFIRE_Y + CONFIG.LIGHT_RADIUS_MAX };
    const { state } = room({ x: 0, y: 0 }, [{ id: "e1", x: start.x, y: start.y }]);
    state.bonfire.fuel = CONFIG.FUEL_MAX;

    let ticks = 0;
    let result = { reached: 0, stuck: 0, killed: [] as string[] };
    while (state.enemies.size > 0 && ticks < 600) {
      result = updateEnemies(state, 1 / 60, 0);
      ticks += 1;
    }

    // 실제로 걸어왔는가 — 제자리에서 타 죽으면 이 검산이 무의미해진다.
    expect(result.stuck).toBe(0);
    expect(result.killed).toEqual([]);
    expect(result.reached).toBe(1);
    expect(state.bonfire.hp).toBe(CONFIG.BONFIRE_MAX_HP - CONFIG.ENEMY_BONFIRE_DAMAGE);
  });

  /**
   * 벽 뒤에서 출발해도 돌아서 도착해야 한다.
   *
   * 화톳불 북쪽 행 17 에는 7타일짜리 가로 벽이 있다. 목표가 그 너머라서 축 분리
   * 슬라이딩만으로는 절대 못 빠져나온다 — 미끄러지는 쪽이 늘 목표 방향이라
   * 벽 밑에 눌러앉는다. 벽 따라 걷기가 이걸 푼다.
   */
  it("벽 뒤에서 출발한 적도 돌아서 화톳불에 닿는다", () => {
    // 행 17(y 272~288) 가로 벽의 **북쪽**. 몸통이 벽에 걸치지 않는 자리를 쓴다 —
    // 실제 스폰은 isWalkable 을 통과하므로 겹친 채로 생기지 않는다.
    const { state } = room({ x: 0, y: 0 }, [
      { id: "behind", x: CONFIG.BONFIRE_X, y: 260 }
    ]);
    const progress = new Map();

    let reached = 0;
    let stuck = 0;
    let ticks = 0;
    while (state.enemies.size > 0 && ticks < 60 * 40) {
      const result = updateEnemies(state, 1 / 60, 0, progress);
      reached += result.reached;
      stuck += result.stuck;
      ticks += 1;
    }

    expect(stuck).toBe(0);
    expect(reached).toBe(1);
    expect(state.bonfire.hp).toBe(CONFIG.BONFIRE_MAX_HP - CONFIG.ENEMY_BONFIRE_DAMAGE);
  });

  /**
   * 그래도 완전히 막힌 적은 스스로 사라져야 한다.
   *
   * 밤은 적이 전부 없어져야 끝난다. 빠져나올 수 없는 적이 하나라도 남으면
   * 게임이 통째로 멈춘다 — 벽 따라 걷기의 최후 안전장치다.
   */
  it("사방이 막힌 적은 시간이 지나면 치워진다", () => {
    // 좌상단 바위 무리(콜 5~7, 행 5~7)의 한가운데. 어느 쪽으로도 못 나간다.
    const { state } = room({ x: 0, y: 0 }, [
      { id: "walled", x: 6 * CONFIG.TILE + 8, y: 6 * CONFIG.TILE + 8 }
    ]);
    const progress = new Map();

    let total = 0;
    let stuck = 0;
    while (state.enemies.size > 0 && total < 20_000) {
      stuck += updateEnemies(state, 1 / 60, 0, progress).stuck;
      total += 1000 / 60;
    }

    expect(stuck).toBe(1);
    expect(state.enemies.size).toBe(0);
    expect(total).toBeGreaterThanOrEqual(CONFIG.ENEMY_STUCK_TIMEOUT_MS);
    // 갇혀 있던 동안 화톳불은 멀쩡하다.
    expect(state.bonfire.hp).toBe(CONFIG.BONFIRE_MAX_HP);
  });

  it("플레이어와 닿으면 밀어내고 경직시키되 죽이지는 않는다", () => {
    const { state, player } = room({ x: OPEN.x, y: OPEN.y }, [
      { id: "e1", x: OPEN.x + 4, y: OPEN.y }
    ]);
    updateEnemies(state, 1 / 60, 10_000);
    expect(player.stunnedUntil).toBe(10_000 + CONFIG.ENEMY_CONTACT_STUN_MS);
    expect(player.x).toBeLessThan(OPEN.x);
  });
});
