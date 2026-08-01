/**
 * 메시지 이름을 상수로 묶는다.
 *
 * 문자열을 클라와 서버에 따로 적으면 오타 하나가 조용히 동작하지 않는 기능이 된다.
 * 여기 없는 이름은 쓰지 않는다.
 */
export const CLIENT_MESSAGES = {
  MOVE: "move",
  /**
   * E 키. **페이로드가 없다.**
   *
   * 클라가 "무엇을" 채집/투입할지 정하지 않는다. 서버가 자기가 아는 좌표로
   * 대상을 고른다 — 보낼 것이 없으면 위조할 것도 없다.
   */
  INTERACT: "interact",
  /**
   * Space. **페이로드가 없다.**
   *
   * 클라가 "여기서 여길 쳤다"를 보내면 그게 곧 치트 벡터다. 서버가 자기가 아는
   * 좌표와 facing 으로 히트박스를 만든다.
   */
  ATTACK: "attack",
  /** 화톳불 근처의 지정 슬롯에 방어 시설을 짓는다. */
  BUILD: "build",
  /** Q. 역할별 잿불 스킬. 좌표와 대상은 서버가 고른다. */
  SKILL: "skill",
  /** 밤을 넘긴 뒤 팀 축복에 한 표를 던진다. */
  VOTE_UPGRADE: "voteUpgrade"
} as const;

export const SERVER_MESSAGES = {
  /**
   * 장작을 화톳불에 넣었다. **연출 전용.**
   *
   * 연료 자체는 상태(bonfire.fuel)로 동기화되므로 이 메시지를 놓쳐도 게임은
   * 성립한다. 누가 얼마나 넣었는지 알려 주는 토스트일 뿐이다.
   */
  WOOD_DEPOSITED: "woodDeposited",
  /** 다른 사람의 스윙. 놓쳐도 되는 연출이라 상태가 아니라 이벤트다. */
  ATTACK_SWUNG: "attackSwung",
  /** 피격 깜빡임 / 사망 연출. 적의 소멸 자체는 상태 맵이 알려 준다. */
  ENEMY_HIT: "enemyHit",
  BONFIRE_DAMAGED: "bonfireDamaged",
  ROUND_ENDED: "roundEnded",
  /** 역할 스킬의 화면 연출 전용 이벤트. */
  SKILL_CAST: "skillCast"
} as const;
