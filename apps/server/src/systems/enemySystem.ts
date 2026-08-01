import {
  CONFIG,
  isWalkable,
  lightRadius,
  resolveMovement,
  type EnemyKind,
  type GameState,
  type Point2D
} from "@ember/shared";

/** 한 병종의 기본 수치. 상태에는 kind 만 싣고 수치는 양쪽 코드가 공유한다. */
export function enemyStats(kind: EnemyKind) {
  return CONFIG.ENEMY_STATS[kind];
}

/**
 * 이번 밤에 나올 적의 수.
 *
 * 인원이 늘면 연료는 쉽게 차지만 적도 함께 는다. 그래서 사람이 많아도
 * 마냥 쉬워지지 않는다.
 *
 * ⚠️ 알려진 한계: 밤 7~10쯤 MAX_ENEMIES 에 닿은 뒤로는 난이도가 오르지 않는다.
 * 적 HP·속도 증가는 확장 C 다.
 */
export function waveSize(nightIndex: number, playerCount: number): number {
  const raw =
    CONFIG.ENEMIES_BASE +
    CONFIG.ENEMIES_PER_NIGHT * Math.max(0, nightIndex) +
    CONFIG.ENEMIES_PER_EXTRA_PLAYER * Math.max(0, playerCount - 1);
  return Math.min(CONFIG.MAX_ENEMIES, raw);
}

/**
 * 맵 가장자리에서 스폰 자리를 뽑는다.
 *
 * 거절 샘플링 — 벽 안이면 버리고 다시 뽑는다. 시도 상한이 있어 막힌 맵에서도
 * 무한루프가 되지 않는다. 다 실패하면 그 하나는 그냥 안 나온다.
 */
export function sampleSpawnPoint(
  random: () => number = Math.random
): Point2D | undefined {
  const width = CONFIG.MAP_W * CONFIG.TILE;
  const height = CONFIG.MAP_H * CONFIG.TILE;
  // 테두리 벽(1타일) 안쪽으로 충분히 들여놓는다.
  const inset = CONFIG.TILE * 1.5;

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const side = Math.floor(random() * 4) % 4;
    const along = random();
    const candidate: Point2D =
      side === 0
        ? { x: along * width, y: inset }
        : side === 1
          ? { x: along * width, y: height - inset }
          : side === 2
            ? { x: inset, y: along * height }
            : { x: width - inset, y: along * height };

    if (isWalkable(candidate, CONFIG.ENEMY_RADIUS)) {
      return candidate;
    }
  }
  return undefined;
}

export interface EnemyUpdateResult {
  /** 불빛에 타 죽은 적. 연출용. */
  killed: string[];
  /** 화톳불에 닿아 자폭한 수. 화톳불 HP 는 이 함수가 이미 깎았다. */
  reached: number;
  /** 갇혀서 치운 적. 정상이면 0이고, 계속 나오면 맵을 손봐야 한다는 신호다. */
  stuck: number;
}

/** 적별 진행 기록. 상태로 보낼 값이 아니라 서버 내부용이다. */
export interface EnemyProgress {
  best: number;
  stuckMs: number;
  /** 벽을 만났을 때 벌릴 방향(+1 / -1). 적마다 하나로 고정한다. */
  slide: 1 | -1;
  /** 지금 정면에서 몇 칸(45°) 틀어 걷고 있는가. 히스테리시스의 핵심. */
  turn: number;
}

/** 회전 단위. ±3이면 최대 135°까지 튼다(180°=되돌아가기는 허용하지 않는다). */
const QUARTER_TURN = Math.PI / 4;
const MAX_TURN = 3;

/**
 * 이번 tick 에 시도할 회전값을 선호 순서대로 만든다.
 *
 * 핵심은 **직전에 고른 방향을 기억하는 것**이다. 매 tick 정면부터 다시 고르면,
 * 벽에 붙었다 떨어졌다 하며 지그재그로 제자리걸음을 한다(실제로 초당 2.5px 밖에
 * 못 갔다). 그래서 "정면 쪽으로 한 칸 되돌리기"를 먼저 보고, 안 되면 지금
 * 방향을 유지하고, 그것도 막히면 선호하는 쪽으로 더 벌린다.
 */
function turnOrder(current: number, slide: 1 | -1): number[] {
  const order: number[] = [];
  const push = (value: number): void => {
    if (value >= -MAX_TURN && value <= MAX_TURN && !order.includes(value)) {
      order.push(value);
    }
  };

  push(current - Math.sign(current)); // 조금씩 정면으로 되돌린다
  push(current); // 안 되면 가던 대로
  for (let step = 1; step <= MAX_TURN * 2; step += 1) {
    push(current + step * slide); // 그래도 막히면 더 벌린다
  }
  for (let value = -MAX_TURN; value <= MAX_TURN; value += 1) {
    push(value); // 최후에는 아무 쪽이나
  }
  return order;
}

/** id 에서 벽 따라가는 방향을 정한다. 순수 함수라 같은 적은 늘 같은 쪽으로 돈다. */
function slideSideFor(id: string): 1 | -1 {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return hash % 2 === 0 ? 1 : -1;
}

/**
 * 적 한 tick.
 *
 * AI 는 이것뿐이다 — **화톳불을 향해 직진.** 플레이어를 추적하지 않는다.
 * 이 결정 하나로 타겟팅·어그로·경로탐색이 통째로 사라지고, 벽 슬라이딩만으로
 * 충분히 자연스러워진다.
 */
export function updateEnemies(
  state: GameState,
  deltaSeconds: number,
  now: number,
  progress: Map<string, EnemyProgress> = new Map()
): EnemyUpdateResult {
  const killed: string[] = [];
  let reached = 0;
  let stuck = 0;

  let beaconCount = 0;
  state.structures.forEach((structure) => {
    if (structure.kind === "beacon") {
      beaconCount += 1;
    }
  });
  const radius = lightRadius(
    state.bonfire.fuel,
    state.lightBonus + beaconCount * CONFIG.BEACON_LIGHT_BONUS
  );
  const lightDps = CONFIG.LIGHT_DPS + beaconCount * CONFIG.BEACON_LIGHT_DPS_BONUS;
  const doomed = new Set<string>();
  const exhaustedStructures = new Set<string>();

  state.enemies.forEach((enemy, id) => {
    const stats = enemyStats(enemy.kind);

    // 방어물은 길을 막지 않는다. 지나가는 적을 한 번 튕겨내거나 태워 없애므로,
    // 충돌/경로탐색 복잡도를 늘리지 않으면서 "어디에 지을까"라는 결정을 만든다.
    state.structures.forEach((structure, structureId) => {
      if (doomed.has(id) || structure.kind === "beacon" || structure.charges <= 0) {
        return;
      }
      const gap = Math.hypot(enemy.x - structure.x, enemy.y - structure.y);
      if (gap > CONFIG.STRUCTURE_TRIGGER_RADIUS) {
        return;
      }

      structure.charges -= 1;
      if (structure.kind === "trap") {
        enemy.hp -= CONFIG.TRAP_DAMAGE;
      } else {
        enemy.hp -= CONFIG.BARRICADE_DAMAGE;
        const fromBonfireX = enemy.x - CONFIG.BONFIRE_X;
        const fromBonfireY = enemy.y - CONFIG.BONFIRE_Y;
        const distance = Math.hypot(fromBonfireX, fromBonfireY);
        if (distance > 0) {
          const pushed = resolveMovement(
            { x: enemy.x, y: enemy.y },
            {
              x: (fromBonfireX / distance) * CONFIG.BARRICADE_KNOCKBACK,
              y: (fromBonfireY / distance) * CONFIG.BARRICADE_KNOCKBACK
            },
            stats.radius
          );
          enemy.x = pushed.x;
          enemy.y = pushed.y;
        }
      }
      if (structure.charges <= 0) {
        exhaustedStructures.add(structureId);
      }
      if (enemy.hp <= 0) {
        doomed.add(id);
        killed.push(id);
      }
    });
    if (doomed.has(id)) {
      return;
    }

    const toBonfireX = CONFIG.BONFIRE_X - enemy.x;
    const toBonfireY = CONFIG.BONFIRE_Y - enemy.y;
    const distance = Math.hypot(toBonfireX, toBonfireY);

    if (distance <= CONFIG.BONFIRE_RADIUS + stats.radius) {
      state.bonfire.hp = Math.max(
        0,
        state.bonfire.hp - stats.bonfireDamage
      );
      doomed.add(id);
      reached += 1;
      return;
    }

    let seen = progress.get(id);
    if (!seen) {
      seen = { best: distance, stuckMs: 0, slide: slideSideFor(id), turn: 0 };
      progress.set(id, seen);
    }

    if (distance > 0) {
      const step = stats.speed * deltaSeconds;
      const dirX = toBonfireX / distance;
      const dirY = toBonfireY / distance;
      const from = { x: enemy.x, y: enemy.y };

      // 45°씩 벌려 가며 갈 수 있는 첫 방향으로 간다.
      //
      // 축 분리 슬라이딩(resolveMovement)은 여기 쓰면 안 된다. 그건 늘 목표
      // 쪽으로 미끄러뜨리므로, 목표가 벽 **너머**에 있으면 벽 밑에 눌러앉는다.
      // 수직으로만 밀어도 안 된다 — 목표에서 비껴 서는 순간 그 수직이 다시
      // 벽을 향해 좌우로 진동한다(둘 다 실제로 겪었다).
      //
      // 선호하는 회전 방향(slide)은 적마다 고정이라 같은 벽에서 갈팡질팡하지
      // 않는다. 경로탐색 없이 이 정도면 이 맵에서는 충분하다.
      const baseAngle = Math.atan2(dirY, dirX);
      for (const turn of turnOrder(seen.turn, seen.slide)) {
        const angle = baseAngle + QUARTER_TURN * turn;
        const candidate = {
          x: from.x + Math.cos(angle) * step,
          y: from.y + Math.sin(angle) * step
        };
        if (isWalkable(candidate, stats.radius)) {
          enemy.x = candidate.x;
          enemy.y = candidate.y;
          seen.turn = turn;
          break;
        }
      }
    }

    // 그래도 나아가지 못하면(막다른 곳) 시간이 지난 뒤 치운다.
    const remaining = Math.hypot(
      CONFIG.BONFIRE_X - enemy.x,
      CONFIG.BONFIRE_Y - enemy.y
    );
    if (remaining < seen.best - 0.5) {
      seen.best = remaining;
      seen.stuckMs = 0;
    } else {
      seen.stuckMs += deltaSeconds * 1000;
      if (seen.stuckMs >= CONFIG.ENEMY_STUCK_TIMEOUT_MS) {
        doomed.add(id);
        stuck += 1;
        return;
      }
    }

    // 불빛 안이면 탄다. 빛만으로는 못 죽지만 플레이어의 공격 횟수를 줄여 준다.
    if (Math.hypot(CONFIG.BONFIRE_X - enemy.x, CONFIG.BONFIRE_Y - enemy.y) <= radius) {
      enemy.hp -= lightDps * deltaSeconds;
      if (enemy.hp <= 0) {
        doomed.add(id);
        killed.push(id);
        return;
      }
      if (stats.fuelDrain > 0) {
        state.bonfire.fuel = Math.max(0, state.bonfire.fuel - stats.fuelDrain * deltaSeconds);
      }
    }

    // 플레이어와 닿으면 밀어내고 잠깐 굳힌다. **데미지는 없다** —
    // 사망을 넣는 순간 부활 지점·대기·관전·전멸 판정이 줄줄이 따라온다.
    state.players.forEach((player) => {
      if (player.stunnedUntil > now) {
        return;
      }
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const gap = Math.hypot(dx, dy);
      if (gap > stats.radius + CONFIG.PLAYER_RADIUS || gap === 0) {
        return;
      }
      const pushed = resolveMovement(
        { x: player.x, y: player.y },
        {
          x: (dx / gap) * CONFIG.PLAYER_KNOCKBACK,
          y: (dy / gap) * CONFIG.PLAYER_KNOCKBACK
        }
      );
      player.x = pushed.x;
      player.y = pushed.y;
      player.stunnedUntil = now + CONFIG.ENEMY_CONTACT_STUN_MS;
    });
  });

  for (const id of doomed) {
    state.enemies.delete(id);
    progress.delete(id);
  }
  for (const id of exhaustedStructures) {
    state.structures.delete(id);
  }
  return { killed, reached, stuck };
}
