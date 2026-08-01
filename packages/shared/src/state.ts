// 서버가 클라이언트에 동기화하는 Colyseus 상태 스키마.
//
// 클라와 서버가 같은 정의를 써야 하므로 shared 에 둔다. 서버는 이 클래스로
// 상태를 만들고, 클라는 SDK 콜백의 타입으로 쓴다.
//
// ⚠️ 이 파일은 @type 데코레이터를 쓴다. tsx(esbuild)는 tsconfig 의 extends 를
// 따라가지 않아, 설정을 명시하지 않으면 다른 워크스페이스 패키지의 이 파일을
// 표준 ES 데코레이터로 잘못 컴파일해 **서버가 기동 중 죽는다.**
// 그래서 apps/server 의 dev/start 스크립트가
// `--tsconfig ../../tsconfig.base.json` 을 직접 넘긴다.
import { MapSchema, Schema, type } from "@colyseus/schema";
import type {
  EnemyKind,
  Facing,
  LandmarkKind,
  MoveState,
  Phase,
  Role,
  StructureKind
} from "./types";

export class PlayerState extends Schema {
  @type("string") sessionId = "";
  @type("string") nickname = "";
  @type("number") x = 0;
  @type("number") y = 0;
  @type("string") facing: Facing = "down";
  @type("string") moveState: MoveState = "idle";
  /** 지고 있는 장작 수(0 ~ WOOD_CARRY_MAX). 서버만 바꾼다. */
  @type("number") carrying = 0;
  /** 이번 판 기여도. 투입한 장작 수 + 처치 수. */
  @type("number") score = 0;
  /**
   * 경직이 풀리는 서버 시각(ms). 0이면 정상.
   *
   * 클라이언트는 이 **값 자체**를 자기 시계와 비교하지 않는다(시계가 다를 수
   * 있다). 값이 커지는 것을 신호로 보고, 서버 좌표로 스냅한 뒤 자기 시계로
   * ENEMY_CONTACT_STUN_MS 만큼 스스로 멈춘다.
   */
  @type("number") stunnedUntil = 0;
  /** 역할은 입장 순서대로 배정하며, 각자의 잿불 스킬이 달라진다. */
  @type("string") role: Role = "warden";
  /** 처치·장작 투입으로 차는 역할 스킬 자원. */
  @type("number") ember = 0;
  /** 서버 시각 기준 스킬 재사용 가능 시각. */
  @type("number") skillReadyAt = 0;
  /** 축복 선택 국면에서 낸 한 표. */
  @type("string") vote = "";
}

/** 맵에 놓인 장작. 존재하면 아직 아무도 안 주운 것이다. */
export class WoodState extends Schema {
  @type("string") id = "";
  @type("number") x = 0;
  @type("number") y = 0;
}

/** 밤에 화톳불로 직진하는 그늘것. 플레이어를 추적하지 않는다. */
export class EnemyState extends Schema {
  @type("string") id = "";
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") hp = 0;
  @type("string") kind: EnemyKind = "shade";
}

/** 낮에만 활성화되는 보상 지점. 사용하면 상태에서 사라진다. */
export class LandmarkState extends Schema {
  @type("string") id = "";
  @type("string") kind: LandmarkKind = "chest";
  @type("number") x = 0;
  @type("number") y = 0;
}

/** 화톳불 주변의 지정 슬롯에 놓이는 방어물. */
export class StructureState extends Schema {
  @type("string") id = "";
  @type("string") kind: StructureKind = "barricade";
  @type("number") x = 0;
  @type("number") y = 0;
  /** 소모형 방어물의 남은 발동 횟수. 봉화는 -1(무한)이다. */
  @type("number") charges = 0;
}

export class BonfireState extends Schema {
  /**
   * 연료. 불빛 반경은 여기서 파생한다(`lightRadius`).
   *
   * 반경을 따로 싣지 않는 이유: 파생값을 둘 다 보내면 언젠가 어긋난다.
   */
  @type("number") fuel = 0;
  /** 0이 되면 라운드가 끝난다. 이 게임의 유일한 패배 조건이다. */
  @type("number") hp = 0;
}

export class GameState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type({ map: WoodState }) woods = new MapSchema<WoodState>();
  @type({ map: EnemyState }) enemies = new MapSchema<EnemyState>();
  @type({ map: LandmarkState }) landmarks = new MapSchema<LandmarkState>();
  @type({ map: StructureState }) structures = new MapSchema<StructureState>();
  @type(BonfireState) bonfire = new BonfireState();

  /** 광맥에서 얻는 팀 재료. 가시 덫 제작에 쓴다. */
  @type("number") materials = 0;
  /** 이번 판 축복으로 누적된 보정. 모두 서버 권한 값이다. */
  @type("number") lightBonus = 0;
  @type("number") attackBonus = 0;
  @type("number") fuelPerWoodBonus = 0;

  /**
   * 국면·밤 번호·마감 시각을 **상태에** 싣는다.
   *
   * 원본의 사고: 입장 직후 일회성 메시지로 보낸 값이 클라 핸들러 등록보다 빨라
   * 유실됐다. 타이밍 경합이 있는 값은 이벤트가 아니라 상태로 보낸다 — 늦게 들어온
   * 플레이어도 지금이 몇 번째 밤인지 즉시 안다.
   */
  @type("string") phase: Phase = "day";
  /** day/dusk 의 카운트다운용 서버 시각(ms). night 에는 0. */
  @type("number") phaseEndsAt = 0;
  @type("number") nightIndex = 0;
  /** 축복 국면에서 화면에 제시할 세 후보. */
  @type("string") upgradeA = "";
  @type("string") upgradeB = "";
  @type("string") upgradeC = "";
}
