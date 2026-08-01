import { describe, expect, it } from "vitest";
import {
  PLAYER_START_POINTS,
  PlayerState,
  tileCenter,
  type MovePayload,
  type Point2D
} from "@ember/shared";
import { validateAndApplyMovement } from "./movementSystem";

// 화톳불 주변 빈 터. 여기서 시작해야 "벽에 막힘"과 "너무 빠름"이 섞이지 않는다.
const START: Point2D = PLAYER_START_POINTS[0]!;

// 맵 반대편 구석. **걸어갈 수 있는 자리**여야 한다 — 벽 안을 찍으면 속도 검사에
// 닿기 전에 blocked 로 걸려서 정작 순간이동을 시험하지 못한다.
const FAR: Point2D = tileCenter(2, 2);

const move = (p: Partial<MovePayload>): MovePayload => ({
  x: START.x,
  y: START.y,
  facing: "down",
  moveState: "walk",
  ...p
});

function playerAtStart(): PlayerState {
  const player = new PlayerState();
  player.x = START.x;
  player.y = START.y;
  return player;
}

describe("이동 검증", () => {
  it("평범한 이동은 받아들이고 순간이동은 거부한다", () => {
    const player = playerAtStart();

    expect(
      validateAndApplyMovement(player, move({ x: START.x + 4 }), 100).accepted
    ).toBe(true);
    expect(player.x).toBe(START.x + 4);

    // 100ms 동안 허용치는 RUN_SPEED*0.1 + TILE = 26.5px. 맵 반대편은 어림없다.
    expect(
      validateAndApplyMovement(player, move({ x: FAR.x, y: FAR.y }), 100)
    ).toEqual({ accepted: false, reason: "too-fast" });

    // 거부된 이동은 상태를 바꾸지 않는다.
    expect(player.x).toBe(START.x + 4);
  });

  it("유한하지 않은 좌표를 거부한다", () => {
    expect(
      validateAndApplyMovement(playerAtStart(), move({ x: Number.NaN }), 100)
    ).toEqual({ accepted: false, reason: "invalid" });

    expect(
      validateAndApplyMovement(
        playerAtStart(),
        move({ y: Number.POSITIVE_INFINITY }),
        100
      )
    ).toEqual({ accepted: false, reason: "invalid" });
  });

  it("알 수 없는 facing / moveState 와 벽 안 좌표를 거부한다", () => {
    expect(
      validateAndApplyMovement(
        playerAtStart(),
        move({ facing: "sideways" as never }),
        100
      )
    ).toEqual({ accepted: false, reason: "invalid" });

    expect(
      validateAndApplyMovement(
        playerAtStart(),
        move({ moveState: "fly" as never }),
        100
      )
    ).toEqual({ accepted: false, reason: "invalid" });

    // (0,0) 은 맵 테두리 벽 안이다.
    expect(
      validateAndApplyMovement(playerAtStart(), move({ x: 0, y: 0 }), 100)
    ).toEqual({ accepted: false, reason: "blocked" });
  });
});
