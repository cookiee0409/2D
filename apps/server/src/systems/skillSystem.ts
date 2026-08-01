import {
  CONFIG,
  resolveMovement,
  type GameState,
  type Role
} from "@ember/shared";

export type SkillResult =
  | { ok: true; role: Role; killed: string[] }
  | {
      ok: false;
      reason: "missing-player" | "not-night" | "cooldown" | "not-enough-ember" | "stunned";
    };

/**
 * 역할 스킬 한 번을 서버 권한으로 처리한다.
 *
 * 어떤 적을 맞췄는지, 불에 연료를 얼마나 넣었는지 모두 서버가 정한다. 따라서
 * 클라이언트는 Q를 눌렀다는 사실만 보낸다.
 */
export function tryUseSkill(state: GameState, sessionId: string, now: number): SkillResult {
  const player = state.players.get(sessionId);
  if (!player) {
    return { ok: false, reason: "missing-player" };
  }
  if (state.phase !== "night") {
    return { ok: false, reason: "not-night" };
  }
  if (player.stunnedUntil > now) {
    return { ok: false, reason: "stunned" };
  }
  if (player.skillReadyAt > now) {
    return { ok: false, reason: "cooldown" };
  }
  if (player.ember < CONFIG.SKILL_EMBER_COST) {
    return { ok: false, reason: "not-enough-ember" };
  }

  player.ember -= CONFIG.SKILL_EMBER_COST;
  player.skillReadyAt = now + CONFIG.SKILL_COOLDOWN_MS;
  const killed: string[] = [];

  if (player.role === "carrier") {
    state.bonfire.fuel = Math.min(CONFIG.FUEL_MAX, state.bonfire.fuel + CONFIG.CARRIER_SKILL_FUEL);
    return { ok: true, role: player.role, killed };
  }

  const targets = Array.from(state.enemies.entries())
    .map(([id, enemy]) => ({
      id,
      enemy,
      distance: Math.hypot(enemy.x - player.x, enemy.y - player.y)
    }))
    .sort((a, b) => a.distance - b.distance);

  const affected =
    player.role === "warden"
      ? targets.filter((target) => target.distance <= CONFIG.WARDEN_SKILL_RADIUS)
      : targets.slice(0, CONFIG.SCOUT_SKILL_TARGETS);

  for (const target of affected) {
    const damage =
      player.role === "warden" ? CONFIG.WARDEN_SKILL_DAMAGE : CONFIG.SCOUT_SKILL_DAMAGE;
    target.enemy.hp -= damage;
    if (target.enemy.hp <= 0) {
      state.enemies.delete(target.id);
      player.score += 1;
      killed.push(target.id);
      continue;
    }

    if (player.role === "warden" && target.distance > 0) {
      const pushed = resolveMovement(
        { x: target.enemy.x, y: target.enemy.y },
        {
          x: ((target.enemy.x - player.x) / target.distance) * CONFIG.WARDEN_SKILL_KNOCKBACK,
          y: ((target.enemy.y - player.y) / target.distance) * CONFIG.WARDEN_SKILL_KNOCKBACK
        }
      );
      target.enemy.x = pushed.x;
      target.enemy.y = pushed.y;
    }
  }

  return { ok: true, role: player.role, killed };
}
