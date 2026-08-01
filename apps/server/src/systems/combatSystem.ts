import {
  CONFIG,
  attackBox,
  rectHitsCircle,
  resolveMovement,
  type Facing,
  type GameState
} from "@ember/shared";

export interface AttackHit {
  enemyId: string;
  killed: boolean;
}

export type AttackResult =
  | { ok: true; facing: Facing; hits: AttackHit[] }
  | { ok: false; reason: "cooldown" | "missing-player" | "stunned" };

/**
 * 공격 한 번을 처리한다.
 *
 * **클라가 보낸 좌표를 쓰지 않는다.** 서버가 아는 위치와 facing 으로 히트박스를
 * 만든다 — `attack` 메시지에 페이로드가 없는 이유다.
 *
 * 판정 어긋남은 감수한다. 플레이어 위치는 12Hz 로만 올라오므로 서버가 아는
 * 좌표는 최대 83ms + RTT 만큼 낡았다. 달리기(105px/s)면 약 9px 오차이고,
 * ATTACK_REACH(20px)가 대부분 흡수한다. 랙 보상(과거 상태 되감기)은 만들지
 * 않는다 — PvE 협동에서 그 복잡도는 값을 못 한다.
 */
export function tryAttack(
  state: GameState,
  sessionId: string,
  now: number,
  lastAttackAt: Map<string, number>
): AttackResult {
  // 쿨다운은 성공 여부와 무관하게 시도 자체를 기록한다.
  const previous = lastAttackAt.get(sessionId) ?? 0;
  if (now - previous < CONFIG.ATTACK_COOLDOWN_MS) {
    return { ok: false, reason: "cooldown" };
  }
  lastAttackAt.set(sessionId, now);

  const player = state.players.get(sessionId);
  if (!player) {
    return { ok: false, reason: "missing-player" };
  }
  if (player.stunnedUntil > now) {
    return { ok: false, reason: "stunned" };
  }

  const box = attackBox({ x: player.x, y: player.y }, player.facing);
  const hits: AttackHit[] = [];
  const doomed: string[] = [];

  state.enemies.forEach((enemy, id) => {
    if (!rectHitsCircle(box, { x: enemy.x, y: enemy.y }, CONFIG.ENEMY_RADIUS)) {
      return;
    }

    enemy.hp -= CONFIG.ATTACK_DAMAGE + state.attackBonus;
    const killed = enemy.hp <= 0;
    if (killed) {
      doomed.push(id);
      player.score += 1;
      player.ember = Math.min(CONFIG.EMBER_MAX, player.ember + CONFIG.EMBER_PER_KILL);
    } else {
      // 넉백. 벽을 뚫지 않도록 이동 해석을 거친다.
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const length = Math.hypot(dx, dy);
      if (length > 0) {
        const pushed = resolveMovement(
          { x: enemy.x, y: enemy.y },
          {
            x: (dx / length) * CONFIG.ENEMY_KNOCKBACK,
            y: (dy / length) * CONFIG.ENEMY_KNOCKBACK
          },
          CONFIG.ENEMY_RADIUS
        );
        enemy.x = pushed.x;
        enemy.y = pushed.y;
      }
    }
    hits.push({ enemyId: id, killed });
  });

  for (const id of doomed) {
    state.enemies.delete(id);
  }
  return { ok: true, facing: player.facing, hits };
}
