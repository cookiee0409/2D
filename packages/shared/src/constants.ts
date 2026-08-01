import type { EnemyKind, StructureKind } from "./types";

/**
 * 밸런스 값 한 곳.
 *
 * 이 파일이 존재하는 이유는 값 자체가 아니라 **클라와 서버가 같은 숫자를 본다**는
 * 점이다. 클라에서 이동 속도를 올리면 서버 검증 상한도 같이 올라가야 정상
 * 플레이어가 치터로 오판되지 않는다.
 *
 * 값마다 "왜 그 숫자인지"를 남긴다. 반년 뒤 밸런스를 만질 때 이게 전부다.
 * 검산은 기획서 §7 참조.
 */
export const CONFIG = {
  // ── 렌더 ────────────────────────────────────────────────────────────────
  /** 타일 한 칸의 픽셀 크기. 모든 좌표 계산의 기준 단위. */
  TILE: 16,
  /** 논리 해상도. 1080p 에서 정확히 6배, 720p 에서 4배 — 소수 배율이 안 나온다. */
  RENDER_W: 320,
  RENDER_H: 180,

  // ── 맵 ──────────────────────────────────────────────────────────────────
  MAP_W: 48,
  MAP_H: 48,
  /** 맵 정중앙. 타일 (24,24) 의 왼쪽 위 모서리다. */
  BONFIRE_X: 384,
  BONFIRE_Y: 384,

  // ── 이동 ────────────────────────────────────────────────────────────────
  /** 초당 픽셀로 통일한다. 타일/초로 쓰면 곱셈이 사방에 흩어진다. 3.75 타일/초. */
  WALK_SPEED: 60,
  /** 적(45)의 2.3배 — 언제든 뿌리치고 도망칠 수 있어야 한다. */
  RUN_SPEED: 105,
  /** TILE(16)보다 작다 = world.ts 의 네 점 판정이 성립하는 전제 조건. */
  PLAYER_RADIUS: 5,

  // ── 전투 ────────────────────────────────────────────────────────────────
  ATTACK_COOLDOWN_MS: 350,
  /** 몸 중심에서 전방 도달 거리. PLAYER_RADIUS+ENEMY_RADIUS=10 보다 커야 닿는다. */
  ATTACK_REACH: 20,
  /** 좌우 반폭. 18px 폭이면 뭉친 적 두 마리가 가끔 같이 걸린다 — 의도한 보상. */
  ATTACK_HALF_WIDTH: 9,
  ATTACK_DAMAGE: 1,

  // ── 잿불 역할 스킬 ──────────────────────────────────────────────────────
  EMBER_MAX: 100,
  EMBER_PER_KILL: 25,
  EMBER_PER_WOOD: 5,
  SKILL_EMBER_COST: 50,
  SKILL_COOLDOWN_MS: 5_000,
  WARDEN_SKILL_RADIUS: 42,
  WARDEN_SKILL_DAMAGE: 2,
  WARDEN_SKILL_KNOCKBACK: 34,
  SCOUT_SKILL_TARGETS: 3,
  SCOUT_SKILL_DAMAGE: 2,
  CARRIER_SKILL_FUEL: 18,

  // ── 적 ──────────────────────────────────────────────────────────────────
  ENEMY_HP: 3,
  /** 걷기(60)보다 느리다. 뒤로 물러나며 때릴 수 있어야 한다. */
  ENEMY_SPEED: 45,
  ENEMY_RADIUS: 5,
  /** 맞으면 밀린다. 24px = 0.53초어치 전진 취소 = 때리는 만큼 시간을 번다. */
  ENEMY_KNOCKBACK: 24,
  /** 플레이어와 닿으면 플레이어가 잠깐 경직. **사망은 없다.** */
  ENEMY_CONTACT_STUN_MS: 400,
  /** 플레이어가 밀려나는 거리. */
  PLAYER_KNOCKBACK: 20,
  /** 10마리 통과 = 패배. 첫 밤(6마리)은 전부 놓쳐도 살아남는다. */
  ENEMY_BONFIRE_DAMAGE: 10,
  /** 동시 존재 상한. 상태 브로드캐스트 비용의 상한이기도 하다. */
  MAX_ENEMIES: 24,
  /** 웨이브를 한 덩어리로 쏟지 않는다. 3마리씩 1.2초 간격. */
  ENEMY_SPAWN_INTERVAL_MS: 1_200,
  ENEMY_SPAWN_BATCH: 3,
  /**
   * 이 시간 동안 화톳불에 한 발짝도 못 다가가면 적을 없앤다.
   *
   * AI 가 "화톳불로 직진 + 축 분리 슬라이딩"뿐이라 **오목한 구석에서는 두 축이
   * 모두 막혀 영영 멈춘다.** 밤은 적이 전부 사라져야 끝나므로, 그런 적이 하나만
   * 있어도 게임이 통째로 멈춘다. 경로탐색을 넣는 대신 여기서 끊는다.
   */
  ENEMY_STUCK_TIMEOUT_MS: 8_000,

  /** 병종별 수치. 외형만 다른 적이 아니라 대응법이 달라져야 한다. */
  ENEMY_STATS: {
    shade: { hp: 3, speed: 45, bonfireDamage: 10, radius: 5, fuelDrain: 0 },
    runner: { hp: 2, speed: 72, bonfireDamage: 8, radius: 4, fuelDrain: 0 },
    brute: { hp: 8, speed: 30, bonfireDamage: 18, radius: 7, fuelDrain: 0 },
    leech: { hp: 4, speed: 40, bonfireDamage: 8, radius: 5, fuelDrain: 5 },
    boss: { hp: 24, speed: 30, bonfireDamage: 30, radius: 8, fuelDrain: 0 }
  } as Record<EnemyKind, {
    hp: number;
    speed: number;
    bonfireDamage: number;
    radius: number;
    fuelDrain: number;
  }>,
  BOSS_NIGHT_INTERVAL: 5,

  // ── 웨이브 규모 ─────────────────────────────────────────────────────────
  //  적 수 = BASE + PER_NIGHT*밤번호 + PER_EXTRA_PLAYER*(인원-1), MAX_ENEMIES 로 clamp
  //  1인 밤1 = 6 / 4인 밤3 = 16 / 4인 밤7 = 24(상한)
  ENEMIES_BASE: 4,
  ENEMIES_PER_NIGHT: 2,
  ENEMIES_PER_EXTRA_PLAYER: 2,

  // ── 사이클 ──────────────────────────────────────────────────────────────
  DAY_DURATION_MS: 60_000,
  /** "해가 진다" 예고 후 첫 스폰. */
  NIGHT_WARNING_MS: 4_000,
  ROUND_RESET_DELAY_MS: 8_000,
  BLESSING_DURATION_MS: 12_000,

  // ── 화톳불 ──────────────────────────────────────────────────────────────
  /** 적이 여기 닿으면 자폭하며 HP 를 깎는다. */
  BONFIRE_RADIUS: 12,
  BONFIRE_MAX_HP: 100,
  /**
   * 불빛 안 적에게 주는 초당 피해.
   *
   * 기획서 §7.1 의 핵심: 최대 반경(96)에서 화톳불(12)까지 1.87초, 누적 2.24.
   * 적 HP 는 3이므로 **빛만으로는 절대 못 막는다.** 연료는 적을 죽이는 게 아니라
   * 플레이어의 공격 횟수를 3분의 1로 줄인다.
   */
  LIGHT_DPS: 1.2,
  FUEL_MAX: 100,
  /** 만재(5개) 한 번 = 40. 한 사이클을 버티려면 서너 번 왕복해야 한다. */
  FUEL_PER_WOOD: 8,
  /** 100 → 0 까지 약 66초. 낮(60초)보다 짧다 = 계속 채워야 한다. */
  FUEL_DRAIN_PER_SEC: 1.5,
  /** 연료 0 일 때의 불빛 반경. */
  LIGHT_RADIUS_MIN: 24,
  /** 연료 가득일 때. 기획서 §7.1 의 검산이 이 두 값에 걸려 있다. */
  LIGHT_RADIUS_MAX: 96,
  /** 시작 연료. 절반이면 불빛이 보이면서도 채울 이유가 바로 생긴다. */
  FUEL_START: 50,

  // ── 장작 ────────────────────────────────────────────────────────────────
  /** 만재가 되면 돌아와야 한다 = 왕복 루프의 근원. */
  WOOD_CARRY_MAX: 5,
  /** 맵에 동시 존재하는 수. 하나 캐면 다른 자리에 하나 다시 생긴다. */
  WOOD_NODE_COUNT: 14,
  WOOD_RESPAWN_MS: 12_000,
  /** 노드끼리 최소 간격. TILE*1.5 — 겹쳐 보이지 않을 만큼. */
  WOOD_MIN_GAP: 24,
  /** 화톳불 바로 옆에 생기면 왕복이 사라져 루프가 무너진다. */
  WOOD_MIN_BONFIRE_DIST: 96,
  GATHER_RADIUS: 20,
  /** 화톳불은 목표물이니 넉넉하게. */
  DEPOSIT_RADIUS: 28,
  /** 연타로 서버를 두드리지 못하게. */
  INTERACT_COOLDOWN_MS: 200,

  // ── 낮 탐험 · 방어 건설 ─────────────────────────────────────────────────
  LANDMARK_RADIUS: 22,
  LANDMARK_WOOD_REWARD: 2,
  LANDMARK_STATUE_FUEL: 16,
  LANDMARK_EMBER_REWARD: 15,
  BUILD_RADIUS: 64,
  STRUCTURE_TRIGGER_RADIUS: 20,
  STRUCTURE_COST: {
    barricade: { wood: 2, materials: 0 },
    trap: { wood: 1, materials: 1 },
    beacon: { wood: 3, materials: 0 }
  } as Record<StructureKind, { wood: number; materials: number }>,
  BARRICADE_CHARGES: 3,
  BARRICADE_DAMAGE: 3,
  BARRICADE_KNOCKBACK: 36,
  TRAP_CHARGES: 2,
  TRAP_DAMAGE: 4,
  BEACON_LIGHT_BONUS: 12,
  BEACON_LIGHT_DPS_BONUS: 0.55,
  UPGRADE_LIGHT_BONUS: 12,
  UPGRADE_ATTACK_BONUS: 1,
  UPGRADE_FUEL_PER_WOOD_BONUS: 2,
  UPGRADE_MENDER_HEAL: 20,

  // ── 네트워크 ────────────────────────────────────────────────────────────
  /** 서버 시뮬레이션(연료 감소, Phase 4 의 적 이동). 60은 낭비다. */
  SERVER_TICK_HZ: 15,
  /** 위치를 서버로 보내는 횟수. 12면 충분하다 — 60은 낭비다. */
  MOVE_SEND_HZ: 12,
  /** 원격 플레이어 보간 계수. 0에 가까울수록 부드럽고 늦다. 60fps 기준으로 정의. */
  REMOTE_INTERPOLATION: 0.16,
  MAX_PLAYERS: 6
} as const;

export const ROOM_NAME = "emberwatch";
