# 2D 픽셀 게임 참고서 — 별빛 수집가에서 가져갈 것

이 문서는 **새 2D 픽셀 게임 프로젝트를 시작할 때 옆에 두고 보는 참고서**다.
원본은 `Star`(별빛 수집가) — Babylon.js 3D + Colyseus 권한형 멀티플레이어 웹게임.

3D인 부분은 **렌더링 계층에만** 몰려 있다. 서버·네트워크·저장·입력·오디오·빌드는
차원과 무관하므로 대부분 그대로 간다. 아래 코드 조각은 원본에서 옮겨 2D 좌표계로
바꾼 것이고, **새 프로젝트에서 아직 돌려본 적은 없다.** 붙여 넣은 뒤 타입은 한 번씩
확인할 것.

---

## 0. 좌표계 변환 규칙 — 먼저 정하고 시작한다

원본은 3D라 바닥이 `x`/`z`, 높이가 `y`였다. 2D는 축이 둘뿐이므로 먼저 못을 박는다.

| 원본(3D) | 탑다운 2D | 플랫포머 2D |
|---|---|---|
| `x` (좌우) | `x` | `x` |
| `z` (앞뒤, 바닥면) | `y` (화면 세로) | — 없음 |
| `y` (높이, 점프) | — 없음(또는 시각용 `hopOffset`) | `y` (중력축) |
| `rotationY` (바라보는 각도) | `facing: "up"\|"down"\|"left"\|"right"` | `facing: "left"\|"right"` |

**탑다운을 기본으로 잡고 이 문서를 썼다.** 원본 코드에서 `z`를 `y`로 바꾸면 대부분
그대로 컴파일된다.

> 중요: 회전각(`rotationY`)을 float로 네트워크에 실어 보내지 마라. 픽셀 게임은
> 스프라이트가 4방향(또는 8방향)뿐이라, 각도 대신 **방향 열거값**을 보내는 게
> 대역폭도 작고 클라이언트가 스프라이트를 고르기도 쉽다.

---

## 1. 파일별 재사용 판정표

원본 경로 기준. `그대로`는 좌표 이름 변경 수준.

| 원본 파일 | 판정 | 비고 |
|---|---|---|
| `packages/shared/src/constants.ts` | **그대로** | 밸런스 값 한 곳 모으기. 값만 2D 스케일로 |
| `packages/shared/src/messages.ts` | **그대로** | 메시지 이름 상수화 |
| `packages/shared/src/types.ts` | **그대로** | 페이로드 타입 공유 |
| `packages/shared/src/state.ts` | **그대로** | Colyseus 스키마. `z` → `y` |
| `packages/shared/src/validation.ts` | **그대로** | 닉네임/채팅 정화. 렌더링 무관 |
| `packages/shared/src/world.ts` | **개조** | 충돌 형태만 교체. 슬라이딩 로직은 유지 |
| `apps/server/src/rooms/GameRoom.ts` | **그대로** | 권한 구조·타이머 취소 패턴 |
| `apps/server/src/systems/movementSystem.ts` | **그대로** | 속도 상한 검증 |
| `apps/server/src/systems/fragmentSystem.ts` | **그대로** | 스폰 샘플링 + 획득 판정 |
| `apps/server/src/systems/observeSystem.ts` | **그대로** | "좌표를 안 믿는" 판정 패턴 |
| `apps/server/src/storage/ScoreStore.ts` | **그대로** | 인터페이스 + 원자적 파일 쓰기 |
| `apps/client/src/net/GameConnection.ts` | **그대로** | 재접속 백오프 |
| `apps/client/src/net/playerId.ts` | **그대로** | 계정 없는 신원 |
| `apps/client/src/player/InputController.ts` | **그대로** | 키 입력 함정 방어 |
| `apps/client/src/audio/AudioController.ts` | **그대로** | 자동재생 정책 대응 |
| `apps/client/src/audio/synth.ts` | **개조** | 파형만 칩튠으로 |
| `apps/client/src/player/LocalPlayerController.ts` | **개조** | 이동 로직 유지, 카메라 기준 벡터는 삭제 |
| `apps/client/src/player/PlayerAvatar.ts` | **버림** | 보간 공식과 말풍선 타이머만 발췌 |
| `apps/client/src/camera/createGameCamera.ts` | **버림** | 직교 + 픽셀 스냅으로 새로 |
| `apps/client/src/scene/*` (toon/sky/paper/shadows/noise) | **버림** | 3D 셰이더 |
| `apps/client/src/GameApp.ts` | **개조** | 루프 골격·송신 레이트만 |
| 루트 빌드 설정 일체 | **그대로** | 4장 참조 |

---

## 2. 그대로 가져가는 코드

### 2.1 밸런스 상수를 한 파일에

원본 `packages/shared/src/constants.ts`의 핵심은 값이 아니라 **"클라와 서버가 같은
숫자를 본다"**는 점이다. 이동 속도를 클라에서 올리면 서버 검증도 같이 올라가야
치터로 오판되지 않는다.

```ts
// packages/shared/src/constants.ts
export const CONFIG = {
  /** 타일 한 칸의 픽셀 크기. 모든 좌표 계산의 기준 단위. */
  TILE: 16,
  /** 맵 크기(타일). */
  MAP_W: 64,
  MAP_H: 64,

  /** 속도는 "초당 픽셀"로 통일한다. 타일/초로 쓰면 곱셈이 사방에 흩어진다. */
  WALK_SPEED: 60,
  RUN_SPEED: 110,

  /** 서버로 위치를 보내는 횟수. 12면 충분하다 — 60은 낭비다. */
  MOVE_SEND_HZ: 12,
  /** 원격 플레이어 보간 계수. 0에 가까울수록 부드럽고 늦다. */
  REMOTE_INTERPOLATION: 0.16,

  PLAYER_RADIUS: 5,
  COLLECT_RADIUS: 20,
  COLLECT_REQUEST_COOLDOWN_MS: 150,

  MAX_PLAYERS: 8,
  CHAT_MAX_LENGTH: 100,
  CHAT_COOLDOWN_MS: 700,
  CHAT_HISTORY: 10
} as const;

export const ROOM_NAME = "yourgame";
```

> 원본에서 배운 것: 상수마다 **왜 그 값인지** 주석을 남겨라. 원본
> `constants.ts:9`에는 `JUMP_SPEED 7, GRAVITY 20이면 최고 약 1.2m, 체공 0.7초`라고
> 계산 결과가 적혀 있다. 반년 뒤에 밸런스를 만질 때 이게 전부다.

### 2.2 메시지 이름과 페이로드를 공유 패키지에

```ts
// packages/shared/src/messages.ts
export const CLIENT_MESSAGES = {
  MOVE: "move",
  COLLECT: "collect",
  CHAT: "chat"
} as const;

export const SERVER_MESSAGES = {
  ITEM_SPAWNED: "itemSpawned",
  ITEM_COLLECTED: "itemCollected",
  CHAT: "chat"
} as const;
```

```ts
// packages/shared/src/types.ts
export type MoveState = "idle" | "walk" | "run";
export type Facing = "up" | "down" | "left" | "right";

export interface Point2D { x: number; y: number; }

export interface MovePayload extends Point2D {
  facing: Facing;
  moveState: MoveState;
}
```

**`moveState`를 네트워크로 보내고 클라가 그걸로 애니메이션을 고르는 구조는 2D에서도
그대로 유효하다.** 3D는 애니메이션 클립을, 2D는 스프라이트 프레임 행을 고를 뿐이다.
속도 벡터를 보고 클라가 추측하게 두면 원격 플레이어가 멈출 때 걷기 모션이 떤다.

### 2.3 서버 권한 원칙 — 체크리스트

원본이 지키는 규칙. 새 프로젝트에서도 이대로 간다.

- [ ] 아이템 **생성 위치**를 서버가 정한다. 클라는 통보만 받는다.
- [ ] 아이템 **획득자**를 서버가 정한다. 동시에 눌러도 먼저 처리된 하나만 이긴다.
- [ ] 채팅의 **보낸 사람 이름**을 서버가 자기 상태에서 꺼내 쓴다.
      (원본 `GameRoom.ts:153` — 클라가 보낸 닉네임을 그대로 쓰면 사칭이 된다)
- [ ] 클라가 보낸 **좌표를 판정에 쓰지 않는다**. 서버가 아는 위치로 다시 잰다.
      (원본 `observeSystem.ts` 전체가 이 원칙 하나를 보여준다)
- [ ] 모든 요청에 **쿨다운**을 건다. 이동·획득·채팅 전부.
- [ ] 좌표는 `Number.isFinite` 로 먼저 거른다. `NaN` 하나면 상태가 오염된다.

### 2.4 이동 검증 (2D 변환본)

```ts
// apps/server/src/systems/movementSystem.ts
import { CONFIG, isWalkable, type MovePayload, type PlayerState } from "@game/shared";

export interface MovementValidationResult {
  accepted: boolean;
  reason?: "invalid" | "blocked" | "too-fast";
}

export function validateAndApplyMovement(
  player: PlayerState,
  payload: MovePayload,
  elapsedMs: number
): MovementValidationResult {
  if (![payload.x, payload.y].every(Number.isFinite)) {
    return { accepted: false, reason: "invalid" };
  }
  if (!["idle", "walk", "run"].includes(payload.moveState)) {
    return { accepted: false, reason: "invalid" };
  }
  if (!["up", "down", "left", "right"].includes(payload.facing)) {
    return { accepted: false, reason: "invalid" };
  }
  if (!isWalkable(payload)) {
    return { accepted: false, reason: "blocked" };
  }

  // 경과 시간에 상한을 둔다. 오래 끊겼다 돌아온 클라가 한 번에 맵 끝까지
  // 순간이동하는 것을 막는다. 뒤의 여유값은 보간·왕복 오차용이다.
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
```

> **거부했을 때 되돌리지 않는다**는 점에 주의. 원본은 거부하면 그냥 무시하고
> 서버 상태를 유지한다. 클라는 다음 상태 동기화에서 알아서 끌려온다. 강제로
> "너 여기로 돌아가"를 보내면 지연 있는 정상 플레이어가 고무줄처럼 튄다.

### 2.5 충돌 — 축 분리 슬라이딩 (2D 타일맵 버전)

**원본에서 가장 값진 조각.** 벽에 대각선으로 부딪혔을 때 멈추지 않고 미끄러지게
한다. 이게 없으면 조작감이 즉시 나빠진다.

```ts
// packages/shared/src/world.ts
import { CONFIG } from "./constants";
import type { Point2D } from "./types";

/** 0 = 통행 가능, 1 = 벽. 실제로는 타일맵 에디터(Tiled 등) 출력에서 읽는다. */
export const COLLISION: readonly (readonly number[])[] = [/* ... */];

export function isInsideMap(p: Point2D, pad = 0): boolean {
  return p.x >= pad && p.y >= pad &&
    p.x <= CONFIG.MAP_W * CONFIG.TILE - pad &&
    p.y <= CONFIG.MAP_H * CONFIG.TILE - pad;
}

/** 원형 히트박스가 벽 타일과 겹치는가. 둘레 네 점만 본다 — 반지름이 타일보다
 *  작다는 전제이고, 픽셀 게임에서는 거의 항상 그렇다. */
export function collidesWithTile(p: Point2D, r = CONFIG.PLAYER_RADIUS): boolean {
  const points = [
    { x: p.x - r, y: p.y }, { x: p.x + r, y: p.y },
    { x: p.x, y: p.y - r }, { x: p.x, y: p.y + r }
  ];
  return points.some(({ x, y }) => {
    const col = Math.floor(x / CONFIG.TILE);
    const row = Math.floor(y / CONFIG.TILE);
    return (COLLISION[row]?.[col] ?? 1) !== 0;
  });
}

export function isWalkable(p: Point2D, r = CONFIG.PLAYER_RADIUS): boolean {
  return isInsideMap(p, r) && !collidesWithTile(p, r);
}

/**
 * 이동을 해석한다. 통째로 못 가면 축을 분리해 갈 수 있는 만큼만 간다.
 * 벽을 따라 미끄러지는 느낌이 여기서 나온다.
 */
export function resolveMovement(
  current: Point2D,
  delta: Point2D,
  r = CONFIG.PLAYER_RADIUS
): Point2D {
  const full = { x: current.x + delta.x, y: current.y + delta.y };
  if (isWalkable(full, r)) return full;

  const xOnly = { x: current.x + delta.x, y: current.y };
  const resolvedX = isWalkable(xOnly, r) ? xOnly.x : current.x;
  const yOnly = { x: resolvedX, y: current.y + delta.y };
  return { x: resolvedX, y: isWalkable(yOnly, r) ? yOnly.y : current.y };
}
```

**클라와 서버가 이 함수를 함께 쓴다.** 클라는 즉시 반응을 만들고(`resolveMovement`),
서버는 결과를 검증한다(`isWalkable`). 같은 코드라서 판정이 어긋나지 않는다. 이게
공유 패키지를 두는 가장 큰 이유다.

> **원본 `world.ts:20`의 실패담 — 반드시 읽을 것.**
> 나무 한 그루 자리에 8×4m 충돌 상자를 뒀는데 화면에는 줄기 굵기 0.6m짜리 나무만
> 서 있었다. 그 주변이 통째로 **보이지 않는 벽**이 됐고 원인을 찾는 데 오래 걸렸다.
> 2D 타일맵에서도 똑같이 재발한다 — 나무 스프라이트가 3타일 높이라고 3타일을 전부
> 막으면 안 된다. **막을 것은 밑동 한 칸이다.** 충돌 레이어를 눈으로 볼 수 있게
> 디버그 오버레이(반투명 빨강)를 첫날에 만들어 둬라.

### 2.6 아이템 스폰 — 거절 샘플링

```ts
// apps/server/src/systems/itemSystem.ts
export function createItemPositions(
  origin: Point2D,
  count: number,
  random: () => number = Math.random
): Point2D[] {
  const positions: Point2D[] = [];
  const minGap = CONFIG.TILE * 1.5;

  for (let i = 0; i < count; i += 1) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const angle = random() * Math.PI * 2;
      const radius = CONFIG.SCATTER_MIN +
        random() * (CONFIG.SCATTER_MAX - CONFIG.SCATTER_MIN);
      const candidate = {
        x: origin.x + Math.cos(angle) * radius,
        y: origin.y + Math.sin(angle) * radius
      };
      const separated = positions.every(
        (p) => Math.hypot(p.x - candidate.x, p.y - candidate.y) >= minGap
      );
      // 벽 안이나 서로 겹치는 자리는 버리고 다시 뽑는다.
      if (isWalkable(candidate, CONFIG.TILE / 2) && separated) {
        positions.push(candidate);
        break;
      }
    }
  }
  return positions; // 40번 다 실패하면 그 하나는 그냥 없다. 게임은 계속된다.
}
```

핵심 두 가지: **`random` 을 인자로 받아** 테스트에서 고정 시드를 넣을 수 있게 한 것,
그리고 **시도 횟수 상한**을 둬서 막힌 맵에서 무한루프에 빠지지 않게 한 것.

### 2.7 획득 판정 — 쿨다운·존재·거리·중복

```ts
export function tryCollect(
  state: GameState,
  sessionId: string,
  itemId: string,
  now: number,
  lastCollectAt: Map<string, number>
): CollectResult {
  // 1) 쿨다운. 성공 여부와 무관하게 시도 자체를 기록한다 — 실패했을 때만
  //    기록을 안 하면 연타로 서버를 두드릴 수 있다.
  const previous = lastCollectAt.get(sessionId) ?? 0;
  if (now - previous < CONFIG.COLLECT_REQUEST_COOLDOWN_MS) {
    return { ok: false, reason: "cooldown" };
  }
  lastCollectAt.set(sessionId, now);

  const player = state.players.get(sessionId);
  if (!player) return { ok: false, reason: "missing-player" };

  // 2) 존재 확인. 이미 남이 가져갔으면 여기서 끝난다 = 중복 지급 방지.
  const item = state.items.get(itemId);
  if (!item) return { ok: false, reason: "missing-item" };

  // 3) 거리. 서버가 아는 좌표로 잰다.
  if (Math.hypot(player.x - item.x, player.y - item.y) > CONFIG.COLLECT_RADIUS) {
    return { ok: false, reason: "too-far" };
  }

  // 4) 삭제와 지급이 한 함수 안에서 연달아 일어난다. Node는 단일 스레드라
  //    이 사이에 다른 요청이 끼어들 수 없다 — 그래서 락이 필요 없다.
  state.items.delete(itemId);
  player.score += 1;
  return { ok: true, nickname: player.nickname, score: player.score };
}
```

### 2.8 채팅 정화 — 눈에 안 보이는 공격을 막는다

원본 `validation.ts`를 **그대로** 가져간다. 2D와 완전히 무관하다.

```ts
/** 제어문자. 줄바꿈으로 채팅창을 밀어 올리거나 로그를 위조하는 데 쓰인다. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;
/** 폭이 없거나 방향을 뒤집는 문자. 길이 제한과 도배 판정을 우회하고
 *  뒤 글자의 순서를 바꾼다. */
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;

export function sanitizeChat(raw: string, maxLength: number): string {
  return raw
    .normalize("NFKC")
    .replace(CONTROL, " ")
    .replace(INVISIBLE, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}
```

부수 규칙 세 개:

1. **자르고 나서 다듬는다.** 원본 `GameRoom.ts:133` — 아주 긴 문자열에 정규식을
   먼저 돌리면 그게 곧 공격 수단이다. `slice(0, max * 4)` 로 먼저 자른다.
2. **HTML 태그를 지우지 않는다.** 클라가 `textContent`로 넣으면 `<script>`는 그냥
   여덟 글자다. 정규식 필터를 만들면 우회 가능한 구멍을 하나 더 만드는 셈이다.
3. **같은 말 연타도 도배다.** 쿨다운과 별개로 직전 문장을 기억해 막는다.

### 2.9 계정 없는 신원 + 점수 저장소

`playerId.ts`(localStorage UUID) + `ScoreStore.ts`(인터페이스 + 파일 구현)를
그대로 가져간다. 세 가지가 핵심이다.

- **닉네임을 저장 키로 쓰지 않는다.** 남의 기록을 가져갈 수 있다.
- **원자적 쓰기**: `tmp` 파일에 쓰고 `rename` 한다. 쓰는 도중에 죽어도 반쯤 쓰인
  JSON이 남지 않는다. 그리고 쓰기를 프라미스 체인으로 **한 줄로 세운다**
  (`this.writing = this.writing.then(...)`) — 동시에 두 번 쓰면 파일이 섞인다.
- **저장 실패가 게임을 멈추지 않는다.** 전부 `catch`하고 `console.warn`만 남긴다.

저장 시점도 그대로 따를 만하다. 원본은 **나갈 때 한 번**만 쓴다 — 아이템 주울
때마다 쓰면 방이 붐빌 때 디스크 I/O가 폭증한다.

> 무료 호스팅(Render Free 등)은 재시작 때 디스크가 지워진다. `ScoreStore`
> 인터페이스만 지키면 나중에 SQLite/Postgres 구현을 하나 더 만들어 갈아끼울 수 있다.

### 2.10 재접속 백오프

```ts
const RETRY_DELAYS_MS = [2_000, 3_000, 5_000, 8_000, 13_000, 13_000, 13_000];
```

피보나치로 늘리다 13초에서 멈춘다. 무한히 늘리면 사용자가 포기하고, 고정 간격이면
서버가 죽었을 때 전원이 동시에 두드린다. 재시도 횟수를 UI로 보여주는 콜백
(`onRetry`)이 있는 것도 그대로 가져갈 만하다.

### 2.11 입력 컨트롤러 — 2D에서도 똑같이 밟는 함정 세 개

```ts
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement;
}

export class InputController {
  private readonly pressed = new Set<string>();
  private actionQueued = false;

  constructor() {
    window.addEventListener("keydown", (event) => {
      // (1) 채팅 입력 중에는 캐릭터가 움직이면 안 된다. 그리고 pressed를 비운다 —
      //     비우지 않으면 W를 누른 채 채팅을 열었을 때 계속 걷는다.
      if (isTyping(event.target)) { this.pressed.clear(); return; }

      // (2) 눌러 두면 OS가 반복 이벤트를 쏜다. 한 번 눌러 한 번 발동하는 키는 건너뛴다.
      if (event.repeat && event.code === "KeyE") return;

      if (event.code === "Space") event.preventDefault(); // 기본 동작이 스크롤

      this.pressed.add(event.code);
      if (event.code === "KeyE") this.actionQueued = true;
    });
    window.addEventListener("keyup", (e) => this.pressed.delete(e.code));
    // (3) 창을 벗어나면 keyup이 안 온다. 알트탭 후 돌아오면 계속 걷고 있다.
    window.addEventListener("blur", () => this.pressed.clear());
  }

  get horizontal(): number {
    return Number(this.pressed.has("KeyD")) - Number(this.pressed.has("KeyA"));
  }
  get vertical(): number {
    return Number(this.pressed.has("KeyS")) - Number(this.pressed.has("KeyW"));
    // 주의: 2D는 화면 아래가 +y다. 3D 원본과 부호가 반대다.
  }
  /** 한 번 누른 것을 한 번만 소비한다. 프레임 경계에서 입력이 씹히지 않는다. */
  consumeAction(): boolean {
    const queued = this.actionQueued;
    this.actionQueued = false;
    return queued;
  }
}
```

### 2.12 오디오 — 픽셀 게임에 오히려 더 잘 맞는다

`AudioController` + `synth.ts`를 가져간다. 효과음을 파일로 받지 않고 WebAudio로
합성하면 출처·라이선스·용량 관리가 통째로 사라진다.

`AudioController`에서 지킬 것:

- **`AudioContext`를 미리 만들지 않는다.** 브라우저 자동재생 정책 때문에 첫 사용자
  입력 시점에 `unlock()`으로 만든다. 그 전의 `play()`는 조용히 무시한다.
- **같은 소리 겹침 방지**: 마지막 재생 후 0.04초 안이면 건너뛴다. 아이템 여러 개를
  동시에 먹었을 때 소리가 찢어지는 것을 막는다.
- **볼륨은 localStorage에**, 읽기 실패는 기본값으로 흘린다.

`synth.ts`의 뼈대(`짧은 파형 + 빠르게 닫히는 엔벨로프`)는 그대로 두고 **파형만
바꾸면 칩튠이 된다**:

| 원본(아니메 톤) | 픽셀/칩튠 |
|---|---|
| `type: "sine"` | `type: "square"` (8bit 기본) |
| `type: "triangle"` | `type: "triangle"` (베이스는 그대로 좋다) |
| `attack: 0.008` (부드럽게) | `attack: 0.001` (딱 끊어지게) |
| `exponentialRampToValueAtTime` 매끄러운 글리산도 | 주파수를 **계단식으로** `setValueAtTime` 여러 번 — 아르페지오 |

```ts
// 픽셀 게임 획득음: 계단식 상승 아르페지오
fragmentCollect: (ctx, out) => {
  const steps = [880, 1174, 1568]; // A5 - D6 - G6
  steps.forEach((freq, i) => {
    window.setTimeout(() => {
      tone(ctx, out, { from: freq, to: freq, duration: 0.06,
                       type: "square", peak: 0.2, attack: 0.001 });
    }, i * 45);
  });
}
```

### 2.13 송신 레이트와 보간

```ts
// 게임 루프 안
this.sendAccumulator += deltaSeconds;
const interval = 1 / CONFIG.MOVE_SEND_HZ;
if (this.sendAccumulator >= interval) {
  this.sendAccumulator %= interval;   // -= 가 아니라 %= : 프레임이 밀려도 안 쌓인다
  sendMove(localPlayer.snapshot());
}
```

```ts
// 원격 플레이어 보간 — 프레임률에 독립적인 감쇠 공식
const amount = 1 - Math.pow(1 - CONFIG.REMOTE_INTERPOLATION, deltaSeconds * 60);
pos.x += (target.x - pos.x) * Math.min(1, amount);
pos.y += (target.y - pos.y) * Math.min(1, amount);
```

`t * deltaSeconds` 같은 단순 선형식을 쓰면 144Hz 모니터에서 보간이 다르게 보인다.
위 공식은 **60fps 기준으로 정의된 계수를 어떤 프레임률에서도 같게** 만든다.

⚠️ **2D 픽셀에서는 여기에 한 줄이 더 붙는다. 3장을 볼 것.**

---

## 3. 2D 픽셀에서 반드시 달라지는 것

원본이 답을 주지 못하는 영역. 새로 결정해야 한다.

### 3.1 픽셀 스냅 — 가장 먼저 부딪히는 문제

보간한 위치는 `x = 103.47` 같은 소수다. 이걸 그대로 그리면 스프라이트가 **반 픽셀
위에 떠서 흐려진다.** 픽셀 아트가 뭉개지는 원인 1위다.

```ts
// 위치는 소수로 계산하고, 그리기 직전에만 정수로 스냅한다.
sprite.x = Math.round(entity.x);
sprite.y = Math.round(entity.y);
```

**논리 좌표는 절대 반올림하지 마라.** 물리에 반올림을 넣으면 느린 이동이 아예
멈추거나 계단처럼 튄다. 스냅은 렌더링 단계에서만.

### 3.2 카메라

- **직교 투영**, 확대는 **정수배만**(1×, 2×, 3×). 2.5×를 허용하면 픽셀 크기가
  들쭉날쭉해진다.
- 카메라 위치도 정수로 스냅한다. 카메라가 소수면 화면 전체가 흐려진다.
- 저해상도 렌더 타깃(예: 320×180)에 그린 뒤 통째로 정수배 확대하는 방식이 가장
  깔끔하다. 텍스처 필터는 반드시 **NEAREST**.

### 3.3 깊이 정렬 (3D에는 없던 개념)

탑다운 2D는 캐릭터가 나무 **뒤**로 갈 수도 **앞**으로 갈 수도 있다. 매 프레임
`y` 기준으로 정렬한다.

```ts
container.children.sort((a, b) => a.y - b.y);
```

발밑 기준(anchor를 스프라이트 하단에)으로 정렬해야 자연스럽다. 정렬 비용이 아까우면
정적 오브젝트는 미리 레이어를 나누고 동적 개체만 정렬한다.

### 3.4 스프라이트 아틀라스

- 아틀라스에 프레임을 붙여 넣을 때 **1~2px 여백(extrude)** 을 준다. 없으면 확대할 때
  옆 프레임 색이 새어 들어온다(bleeding).
- 프레임 크기를 전부 같게 맞춰라. 제각각이면 애니메이션에서 캐릭터가 떨린다.

### 3.5 애니메이션 상태 머신

원본의 `moveState` 문자열을 그대로 쓰되, 2D는 **방향 × 상태**의 곱이 된다.

```ts
const row = { down: 0, left: 1, right: 2, up: 3 }[facing];
const clip = { idle: [0], walk: [1, 2, 3, 2], run: [4, 5, 6, 5] }[moveState];
```

프레임 진행은 `deltaSeconds` 누적으로. `frameIndex++`를 프레임마다 하면 재생 속도가
모니터 주사율에 묶인다.

### 3.6 점프를 넣는다면

원본은 클라가 점프 궤적을 굴리고 **서버는 높이 상한만** 검증했다. 근거가
`LocalPlayerController.ts:66`에 적혀 있다 — "이 게임에서 높이로 이득 볼 게 없다.
수집 판정은 평면 거리로만 한다."

**2D 플랫포머면 이 전제가 깨진다.** 높이가 곧 도달 가능한 지형이므로, 서버가 중력을
직접 시뮬레이션하거나 최소한 "이 위치에 설 발판이 있는가"를 검증해야 한다.
탑다운에 시각 효과로만 점프를 넣는다면 원본 방식 그대로 괜찮다.

---

## 4. 인프라 — 거의 그대로 복사

### 4.1 모노레포 배선

```
apps/
  client/    렌더러 + 입력 + 오디오 (Vite)
  server/    Colyseus 권한형 서버
packages/
  shared/    상수, 메시지 타입, 스키마, 충돌/검증 공통 로직
```

`pnpm-workspace.yaml`:
```yaml
packages:
  - "apps/*"
  - "packages/*"
```

루트 `package.json` 스크립트 — **`pnpm dev` 하나로 클라+서버가 같이 뜨는 것**이
핵심이다:
```json
{
  "scripts": {
    "dev": "pnpm -r --parallel --stream --filter @game/client --filter @game/server dev",
    "build": "pnpm -r --if-present build",
    "typecheck": "pnpm -r --if-present typecheck",
    "test": "pnpm --filter @game/server test"
  }
}
```

`packages/shared/package.json`은 빌드 없이 소스를 그대로 export 한다. 중간 빌드
단계가 없어 편집 즉시 반영된다:
```json
{ "type": "module", "exports": { ".": "./src/index.ts" } }
```

### 4.2 tsconfig.base.json

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "useDefineForClassFields": false,
    "experimentalDecorators": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true
  }
}
```

`noUncheckedIndexedAccess`가 켜져 있다. 타일맵을 다루면 `COLLISION[row]?.[col]`
같은 옵셔널 체이닝을 강제당하는데, **맵 밖 접근으로 `undefined`가 새는 사고를
컴파일 타임에 막아준다.** 2D 타일 게임에서 특히 값지다.

> ⚠️ **원본이 실제로 겪은 함정**: Colyseus 스키마는 `@type` 데코레이터를 쓴다.
> `tsx`(esbuild)는 tsconfig의 `extends`를 따라가지 않아서, 워크스페이스 다른
> 패키지의 파일을 표준 ES 데코레이터로 잘못 컴파일해 **서버가 기동 중 죽는다.**
> 그래서 서버 스크립트가 `--tsconfig ../../tsconfig.base.json`을 명시로 넘긴다:
> ```json
> "dev": "tsx watch --tsconfig ../../tsconfig.base.json src/index.ts"
> ```

### 4.3 무료 배포 (Vercel 정적 + Render WS 서버)

`vercel.json`:
```json
{
  "framework": "vite",
  "installCommand": "pnpm install --frozen-lockfile",
  "buildCommand": "pnpm --filter @game/client build",
  "outputDirectory": "dist"
}
```

`render.yaml`:
```yaml
services:
  - type: web
    name: game-server
    runtime: node
    plan: free
    region: singapore
    buildCommand: corepack enable && pnpm install --frozen-lockfile && pnpm --filter @game/server build
    startCommand: pnpm --filter @game/server start
    healthCheckPath: /health
    envVars:
      - key: NODE_VERSION
        value: 22.22.0
```

순서: **Render 먼저 배포 → 나온 주소를 Vercel의 `VITE_SERVER_URL`에 입력.**
`/health` 엔드포인트는 첫날에 만들어 둬라.

### 4.4 환경변수로 테스트 배속

원본의 `METEOR_INTERVAL_SCALE`이 좋은 패턴이다. 45~90초 기다려야 하는 이벤트를
`0.02`로 배속해 1초 만에 검증한다. **밸런스 값을 건드리지 않고** 테스트 속도만 바꾼다.

```
METEOR_INTERVAL_SCALE=0.02 pnpm dev
```

새 프로젝트에도 "느린 이벤트 배속 스케일" 환경변수를 하나 넣어 둘 것.

---

## 5. 테스트 전략

**시스템을 순수 함수로 빼면 Room 없이 테스트할 수 있다.** 원본은 이렇게 5종을 건다.

```ts
import { describe, expect, it } from "vitest";
import { PlayerState, type MovePayload } from "@game/shared";
import { validateAndApplyMovement } from "./movementSystem";

const move = (p: Partial<MovePayload>): MovePayload =>
  ({ x: 0, y: 0, facing: "down", moveState: "walk", ...p });

describe("movement validation", () => {
  it("accepts ordinary movement and rejects a teleport", () => {
    const player = new PlayerState();
    expect(validateAndApplyMovement(player, move({ x: 4 }), 100).accepted).toBe(true);
    expect(validateAndApplyMovement(player, move({ x: 900 }), 100))
      .toEqual({ accepted: false, reason: "too-fast" });
    expect(player.x).toBe(4);   // 거부된 이동은 상태를 바꾸지 않는다
  });

  it("rejects non-finite coordinates", () => {
    expect(validateAndApplyMovement(new PlayerState(), move({ x: NaN }), 100))
      .toEqual({ accepted: false, reason: "invalid" });
  });
});
```

최소한 이 다섯 개는 첫 주에 만들어라. 전부 렌더러와 무관해서 **게임 화면 없이 돈다.**

1. 정상 이동 허용 / 순간이동 거부
2. `NaN`·`Infinity` 좌표 거부
3. 스폰 위치가 벽 안에 생기지 않고 서로 최소 간격을 지킨다
4. 획득 거리 검증
5. 같은 아이템의 중복 지급 방지

---

## 6. 원본에서 실제로 깨졌던 것 — 반복하지 말 것

git 로그와 주석에 남아 있는 사고들. 2D에서도 형태만 바뀌어 재발한다.

| 사고 | 교훈 |
|---|---|
| 충돌체가 비주얼보다 커서 **보이지 않는 벽** 생성 | 충돌 레이어 디버그 오버레이를 첫날에 |
| 유성우 중 타이머 이중 예약으로 일정이 서로 취소 | 예약을 `scheduleVersion` 번호로 무효화 (아래) |
| 입장 직후 저장소 로드가 클라 핸들러 등록보다 빨라 기록 유실 | **타이밍 경합이 있는 값은 일회성 메시지가 아니라 상태(state)에 싣는다** |
| Vite가 라이브러리를 사전 번들링해 동적 import 경로가 깨짐 | 동적 import를 쓰는 라이브러리는 `optimizeDeps.exclude` |
| `tsx`가 tsconfig `extends`를 안 따라가 데코레이터 컴파일 실패 | 서버 스크립트에 `--tsconfig` 명시 |

**타이머 취소 패턴** — 재사용 가치가 높다:

```ts
private scheduleVersion = 0;

private scheduleNext(): void {
  const version = ++this.scheduleVersion;   // 이전 예약은 이 순간 무효가 된다
  this.clock.setTimeout(() => {
    if (version !== this.scheduleVersion) return;  // 스스로 물러난다
    if (this.clients.length === 0) return;
    this.fire();
  }, delayMs);
}
```

타이머 핸들을 들고 `clearTimeout` 하는 대신 버전 번호를 올린다. 취소해야 할 타이머가
여러 개일 때 훨씬 단순하고, 핸들을 놓쳐 유령 타이머가 남는 일이 없다.

---

## 7. 기술 선택

| | 추천 |
|---|---|
| 렌더러 | **PixiJS** — 2D 렌더러만 필요하고 구조는 직접 잡을 때. 원본처럼 시스템을 순수 함수로 분리하는 방식과 잘 맞는다 |
| 대안 | **Phaser** — 타일맵·물리·씬 관리가 기본 제공. 빨리 굴리고 싶을 때. 대신 프레임워크 구조를 따라야 한다 |
| 서버 | **Colyseus 그대로.** 렌더러와 완전히 무관하다 — `apps/server`와 `packages/shared`는 손대지 않고 클라만 교체할 수 있다 |
| 타일맵 | **Tiled** (`.tmj` JSON 출력) → 충돌 레이어를 `shared`에서 읽는다 |
| 빌드 | Vite + TypeScript (원본과 동일) |

---

## 8. 첫 주 체크리스트

- [ ] 모노레포 골격 (`apps/client`, `apps/server`, `packages/shared`) + `pnpm dev` 한 방
- [ ] `tsconfig.base.json` 복사, 서버 스크립트에 `--tsconfig` 명시
- [ ] `CONFIG` 상수 파일. 값마다 **왜 그 숫자인지** 주석
- [ ] 좌표계 확정 (탑다운 `x`/`y`, 화면 아래가 `+y`) 후 문서 상단에 못 박기
- [ ] 픽셀 퍼펙트 렌더 설정: 저해상도 렌더 타깃 + NEAREST + 정수배 확대
- [ ] `resolveMovement` (축 분리 슬라이딩) + 충돌 디버그 오버레이
- [ ] 서버 이동 검증 + vitest 5종
- [ ] `InputController` (isTyping / repeat / blur 방어)
- [ ] 송신 12Hz + 프레임률 독립 보간 + **그리기 직전 `Math.round`**
- [ ] `playerId` + `ScoreStore` 인터페이스
- [ ] `/health` 엔드포인트, 배포 설정 두 장
- [ ] 느린 이벤트 배속 환경변수

---

## 부록. 원본 파일 빠른 참조

새 프로젝트에서 막혔을 때 열어 볼 곳. 경로는 `Star` 저장소 기준.

```
packages/shared/src/constants.ts     밸런스 값 + 주석 스타일
packages/shared/src/world.ts:161     isWalkable / resolveMovement
packages/shared/src/validation.ts    닉네임·채팅 정화 (통째로 복사 가능)
packages/shared/src/state.ts         Colyseus 스키마 + 데코레이터 주의사항
apps/server/src/rooms/GameRoom.ts:244  scheduleVersion 타이머 취소
apps/server/src/rooms/GameRoom.ts:153  닉네임 사칭 방지
apps/server/src/systems/movementSystem.ts   속도 상한 검증
apps/server/src/systems/fragmentSystem.ts   거절 샘플링 + 획득 판정
apps/server/src/systems/observeSystem.ts    "좌표를 안 믿는" 판정
apps/server/src/storage/ScoreStore.ts:120   원자적 쓰기 + 쓰기 직렬화
apps/client/src/net/GameConnection.ts       재접속 백오프
apps/client/src/net/playerId.ts             계정 없는 신원
apps/client/src/player/InputController.ts   키 입력 함정 세 개
apps/client/src/audio/AudioController.ts    자동재생 정책 대응
apps/client/src/audio/synth.ts              WebAudio 효과음 합성
apps/client/src/GameApp.ts:277              송신 레이트 제한
```