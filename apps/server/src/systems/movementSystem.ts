import {
  CONFIG,
  FACINGS,
  MOVE_STATES,
  isWalkable,
  type Facing,
  type MovePayload,
  type MoveState,
  type PlayerState
} from "@ember/shared";

export interface MovementValidationResult {
  accepted: boolean;
  reason?: "invalid" | "blocked" | "too-fast";
}

/**
 * 클라가 보낸 위치를 받아들일지 결정한다.
 *
 * 거부해도 **되돌리지 않는다.** 그냥 무시하고 서버 상태를 유지하면 클라는 다음
 * 상태 동기화에서 알아서 끌려온다. 강제로 "너 여기로 돌아가"를 보내면 지연 있는
 * 정상 플레이어가 고무줄처럼 튄다.
 */
export function validateAndApplyMovement(
  player: PlayerState,
  payload: MovePayload | undefined,
  elapsedMs: number
): MovementValidationResult {
  if (!payload) {
    return { accepted: false, reason: "invalid" };
  }
  // NaN 하나면 상태가 오염되고, 그 뒤 모든 거리 계산이 NaN 이 된다. 먼저 거른다.
  if (![payload.x, payload.y].every(Number.isFinite)) {
    return { accepted: false, reason: "invalid" };
  }
  if (!MOVE_STATES.includes(payload.moveState as MoveState)) {
    return { accepted: false, reason: "invalid" };
  }
  if (!FACINGS.includes(payload.facing as Facing)) {
    return { accepted: false, reason: "invalid" };
  }
  if (!isWalkable(payload)) {
    return { accepted: false, reason: "blocked" };
  }

  // 경과 시간에 상한을 둔다. 오래 끊겼다 돌아온 클라가 한 번에 맵 끝까지
  // 순간이동하는 것을 막는다. 뒤의 TILE 은 보간·왕복 오차용 여유값이다.
  const seconds = Math.min(Math.max(elapsedMs, 0), 500) / 1000;
  const allowed = CONFIG.RUN_SPEED * seconds + CONFIG.TILE;
  if (Math.hypot(payload.x - player.x, payload.y - player.y) > allowed) {
    return { accepted: false, reason: "too-fast" };
  }

  player.x = payload.x;
  player.y = payload.y;
  player.facing = payload.facing;
  player.moveState = payload.moveState;
  return { accepted: true };
}
