/**
 * 바라보는 방향.
 *
 * 각도(float)를 네트워크로 보내지 않는 이유: 픽셀 게임은 스프라이트가 4방향뿐이라
 * 각도를 받아도 결국 넷 중 하나로 반올림한다. 열거값이 대역폭도 작고 클라가
 * 스프라이트를 고르기도 쉽다.
 */
export type Facing = "up" | "down" | "left" | "right";

export const FACINGS: readonly Facing[] = ["up", "down", "left", "right"];

/**
 * 이동 상태.
 *
 * 속도 벡터를 보고 클라가 추측하게 두면 원격 플레이어가 멈출 때 걷기 모션이 떤다.
 * 상태를 직접 보내고 클라는 그걸로 애니메이션을 고른다.
 */
export type MoveState = "idle" | "walk" | "run";

export const MOVE_STATES: readonly MoveState[] = ["idle", "walk", "run"];

export interface Point2D {
  x: number;
  y: number;
}

export interface MovePayload extends Point2D {
  facing: Facing;
  moveState: MoveState;
}

export interface JoinOptions {
  nickname: string;
  playerId?: string;
}

/** 서버 → 클라. 화톳불 투입 연출용. */
export interface WoodDepositedPayload {
  nickname: string;
  amount: number;
}

/**
 * 하루의 국면.
 *
 * `dusk` 는 밤 예고 구간이다. 낮이 끝나자마자 적이 나오면 대비할 틈이 없다.
 */
export type Phase = "day" | "dusk" | "night" | "blessing" | "over";

export const PHASES: readonly Phase[] = ["day", "dusk", "night", "blessing", "over"];

/** 밤마다 대응법이 달라지는 그늘것의 병종. */
export type EnemyKind = "shade" | "runner" | "brute" | "leech" | "boss";
export const ENEMY_KINDS: readonly EnemyKind[] = [
  "shade",
  "runner",
  "brute",
  "leech",
  "boss"
];

/** 화톳불 주위 지정 슬롯에만 세우는 방어 시설. */
export type StructureKind = "barricade" | "trap" | "beacon";
export const STRUCTURE_KINDS: readonly StructureKind[] = [
  "barricade",
  "trap",
  "beacon"
];

/** 낮 탐험에서 만나는 랜드마크. */
export type LandmarkKind = "chest" | "ore" | "statue";
export const LANDMARK_KINDS: readonly LandmarkKind[] = ["chest", "ore", "statue"];

/** 영웅의 첫 번째 역할군. 역할은 입장 순서대로 순환 배정한다. */
export type Role = "warden" | "scout" | "carrier";
export const ROLES: readonly Role[] = ["warden", "scout", "carrier"];

/** 밤 사이 팀이 고르는 이번 판 전용 축복. */
export type UpgradeKind = "bright" | "fury" | "thrifty" | "mender";
export const UPGRADE_KINDS: readonly UpgradeKind[] = [
  "bright",
  "fury",
  "thrifty",
  "mender"
];

export interface AttackSwungPayload {
  sessionId: string;
  facing: Facing;
}

export interface EnemyHitPayload {
  enemyId: string;
  killed: boolean;
}

export interface BonfireDamagedPayload {
  hp: number;
}

export interface RoundEndedPayload {
  nights: number;
  scores: { nickname: string; score: number }[];
}

export interface SkillCastPayload {
  sessionId: string;
  role: Role;
}
