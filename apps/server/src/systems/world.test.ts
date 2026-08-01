import { describe, expect, it } from "vitest";
import {
  COLLISION,
  CONFIG,
  MAP_ROWS,
  PROPS,
  assertMapShape,
  assertPropsOnWalls,
  isWalkable,
  propAnchor,
  resolveMovement,
  tileCenter,
  PLAYER_START_POINTS
} from "@ember/shared";

describe("맵 형태", () => {
  it("행/열 수가 CONFIG 와 일치한다", () => {
    expect(() => assertMapShape()).not.toThrow();
  });

  it("모든 입장 위치가 걸어갈 수 있는 자리다", () => {
    for (const point of PLAYER_START_POINTS) {
      expect(isWalkable(point)).toBe(true);
    }
  });

  /**
   * 걸을 수 있는 칸이 전부 하나로 이어져 있는가.
   *
   * 벽으로 완전히 둘러싸인 빈 칸이 생기면 Phase 3 의 장작이 거기 스폰돼 아무도
   * 못 줍는다. 맵을 손으로 고칠 때마다 이 테스트가 잡아준다.
   */
  it("걸을 수 있는 칸이 전부 하나로 이어져 있다", () => {
    const open: boolean[][] = COLLISION.map((row) =>
      row.map((cell) => cell === 0)
    );
    const total = open.reduce(
      (sum, row) => sum + row.filter(Boolean).length,
      0
    );

    const startCol = Math.floor(CONFIG.BONFIRE_X / CONFIG.TILE);
    const startRow = Math.floor(CONFIG.BONFIRE_Y / CONFIG.TILE);
    const stack: [number, number][] = [[startCol, startRow]];
    const seen = new Set<string>([`${startCol},${startRow}`]);

    while (stack.length > 0) {
      const [col, row] = stack.pop()!;
      const neighbours: [number, number][] = [
        [col + 1, row],
        [col - 1, row],
        [col, row + 1],
        [col, row - 1]
      ];
      for (const [nc, nr] of neighbours) {
        const key = `${nc},${nr}`;
        if (seen.has(key) || open[nr]?.[nc] !== true) {
          continue;
        }
        seen.add(key);
        stack.push([nc, nr]);
      }
    }

    expect(seen.size).toBe(total);
  });

  /**
   * 소품은 32×32 라 타일 두 칸을 덮는다. 벽이 아닌 곳에 놓으면 플레이어가
   * 물체를 통과해 지나가고, 그걸 막으려고 충돌을 덧붙이는 순간 비주얼과 판정이
   * 어긋나기 시작한다("보이지 않는 벽"). 이미 벽인 자리에만 놓아 그 문제를
   * 아예 만들지 않는다.
   */
  it("모든 장식 소품이 2×2 벽 블록 위에 놓여 있다", () => {
    expect(PROPS.length).toBeGreaterThan(0);
    expect(() => assertPropsOnWalls()).not.toThrow();
  });

  it("소품 기준점이 덮는 블록의 아래쪽 가운데다", () => {
    const first = PROPS[0]!;
    expect(propAnchor(first)).toEqual({
      x: (first.col + 1) * CONFIG.TILE,
      y: (first.row + 2) * CONFIG.TILE
    });
  });

  it("화톳불 자리가 바닥으로 취급된다", () => {
    expect(MAP_ROWS[24]?.[24]).toBe("B");
    expect(COLLISION[24]?.[24]).toBe(0);
    expect(isWalkable(tileCenter(24, 24))).toBe(true);
  });
});

describe("축 분리 슬라이딩", () => {
  // 행 17의 콜 18~24 가 가로 벽이다. 그 바로 아래에서 위쪽 대각선으로 민다.
  const underWall = { x: 344, y: 295 };

  it("막히지 않으면 통째로 간다", () => {
    const open = tileCenter(24, 26);
    expect(resolveMovement(open, { x: 5, y: 5 })).toEqual({
      x: open.x + 5,
      y: open.y + 5
    });
  });

  it("벽에 대각선으로 부딪히면 멈추지 않고 미끄러진다", () => {
    // 위로는 벽에 막히지만 오른쪽은 열려 있다 → x 만 살아남는다.
    const result = resolveMovement(underWall, { x: 5, y: -5 });
    expect(result.x).toBe(underWall.x + 5);
    expect(result.y).toBe(underWall.y);
  });

  it("두 축이 모두 막히면 제자리에 선다", () => {
    // 맵 왼쪽 위 안쪽 구석. 위/왼쪽이 모두 테두리 벽이다.
    const corner = { x: CONFIG.TILE + 6, y: CONFIG.TILE + 6 };
    expect(isWalkable(corner)).toBe(true);
    expect(resolveMovement(corner, { x: -5, y: -5 })).toEqual(corner);
  });
});
