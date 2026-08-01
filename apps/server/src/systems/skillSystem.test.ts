import { describe, expect, it } from "vitest";
import { CONFIG, EnemyState, GameState, PlayerState, tileCenter, type Role } from "@ember/shared";
import { tryUseSkill } from "./skillSystem";

function setup(role: Role): { state: GameState; player: PlayerState } {
  const state = new GameState();
  state.phase = "night";
  state.bonfire.fuel = 20;
  const player = new PlayerState();
  const point = tileCenter(24, 26);
  player.sessionId = "p1";
  player.x = point.x;
  player.y = point.y;
  player.role = role;
  player.ember = CONFIG.SKILL_EMBER_COST;
  state.players.set(player.sessionId, player);
  return { state, player };
}

function enemy(id: string, x: number, y: number, hp = 2): EnemyState {
  const value = new EnemyState();
  value.id = id;
  value.x = x;
  value.y = y;
  value.hp = hp;
  return value;
}

describe("역할 스킬", () => {
  it("수호자는 가까운 적을 밀어내며 처치하고 잿불을 쓴다", () => {
    const { state, player } = setup("warden");
    state.enemies.set("near", enemy("near", player.x + 10, player.y));
    state.enemies.set("far", enemy("far", player.x + CONFIG.WARDEN_SKILL_RADIUS + 8, player.y));

    expect(tryUseSkill(state, "p1", 1_000)).toEqual({
      ok: true,
      role: "warden",
      killed: ["near"]
    });
    expect(state.enemies.has("far")).toBe(true);
    expect(player.ember).toBe(0);
    expect(player.score).toBe(1);
    expect(tryUseSkill(state, "p1", 1_100)).toEqual({ ok: false, reason: "cooldown" });
  });

  it("정찰자는 거리에 따라 가장 가까운 적 셋까지 맞힌다", () => {
    const { state, player } = setup("scout");
    for (let index = 0; index < 4; index += 1) {
      state.enemies.set(`e${index}`, enemy(`e${index}`, player.x + 8 + index * 8, player.y));
    }

    const result = tryUseSkill(state, "p1", 1_000);
    expect(result.ok && result.killed).toEqual(["e0", "e1", "e2"]);
    expect(state.enemies.has("e3")).toBe(true);
  });

  it("운반꾼은 즉시 연료를 보충한다", () => {
    const { state, player } = setup("carrier");
    expect(tryUseSkill(state, "p1", 1_000)).toEqual({ ok: true, role: "carrier", killed: [] });
    expect(state.bonfire.fuel).toBe(20 + CONFIG.CARRIER_SKILL_FUEL);
    expect(player.skillReadyAt).toBe(1_000 + CONFIG.SKILL_COOLDOWN_MS);
  });
});
