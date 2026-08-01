import { randomUUID } from "node:crypto";
import { Room, type Client } from "@colyseus/core";
import {
  CLIENT_MESSAGES,
  CONFIG,
  DEFENSE_SLOTS,
  EnemyState,
  GameState,
  LANDMARK_DEFINITIONS,
  LandmarkState,
  PLAYER_START_POINTS,
  PlayerState,
  ROLES,
  SERVER_MESSAGES,
  StructureState,
  STRUCTURE_KINDS,
  WoodState,
  isValidNickname,
  sanitizeNickname,
  sanitizePlayerId,
  type AttackSwungPayload,
  type BonfireDamagedPayload,
  type EnemyHitPayload,
  type EnemyKind,
  type JoinOptions,
  type MovePayload,
  type Point2D,
  type RoundEndedPayload,
  type SkillCastPayload,
  type StructureKind,
  type UpgradeKind,
  type WoodDepositedPayload
} from "@ember/shared";
import { tryAttack } from "../systems/combatSystem";
import {
  sampleSpawnPoint,
  updateEnemies,
  waveSize,
  type EnemyProgress
} from "../systems/enemySystem";
import { tryUseSkill } from "../systems/skillSystem";
import { validateAndApplyMovement } from "../systems/movementSystem";
import {
  createWoodPositions,
  sampleWoodPosition,
  tryInteract
} from "../systems/woodSystem";

/**
 * 느린 이벤트 배속.
 *
 * 낮 60초를 매번 기다리며 밤을 검증할 수는 없다. `PHASE_SCALE=0.1 pnpm dev` 로
 * 10배속. **밸런스 값은 건드리지 않고** 대기 시간만 줄인다.
 */
function readPhaseScale(): number {
  // `--port` 와 같은 이유로 인자도 받는다: Windows 에서는 `PHASE_SCALE=x cmd`
  // 형태를 쓸 수 없어 npm 스크립트에 환경변수를 앞에 붙일 수 없다.
  const flagIndex = process.argv.indexOf("--phase-scale");
  const fromFlag = flagIndex >= 0 ? process.argv[flagIndex + 1] : undefined;
  const parsed = Number.parseFloat(fromFlag ?? process.env.PHASE_SCALE ?? "1");
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export class GameRoom extends Room<{ state: GameState }> {
  state = new GameState();
  maxClients = CONFIG.MAX_PLAYERS;

  /** 세션별 마지막으로 **받아들인** 이동 시각. 속도 상한 계산의 기준이다. */
  private readonly lastMoveAt = new Map<string, number>();
  private readonly lastInteractAt = new Map<string, number>();
  private readonly lastAttackAt = new Map<string, number>();
  private readonly lastBuildAt = new Map<string, number>();
  /** 세션 ID(접속마다 바뀜) → 플레이어 ID(브라우저가 들고 다님). */
  private readonly playerIds = new Map<string, string>();
  /** 적별 진행 상황. 갇힌 적을 찾아내는 데만 쓴다(상태로 보내지 않는다). */
  private readonly enemyProgress = new Map<string, EnemyProgress>();

  private joinCounter = 0;
  private woodCounter = 0;
  private enemyCounter = 0;
  /** 이번 밤에 아직 내보내지 않은 적 수. */
  private pendingSpawns = 0;
  /** 보스 밤에는 첫 스폰을 보스로 고정한다. */
  private bossPending = false;
  private readonly phaseScale = readPhaseScale();

  /**
   * 예약 무효화 번호.
   *
   * 타이머 핸들을 들고 clearTimeout 하는 대신 번호를 올린다. 취소해야 할 타이머가
   * 여러 개일 때 훨씬 단순하고, 핸들을 놓쳐 유령 타이머가 남는 일이 없다.
   * 원본이 유성우 일정이 서로를 취소하는 사고를 겪고 얻은 패턴이다.
   */
  private scheduleVersion = 0;

  onCreate(): void {
    this.resetRound();

    this.setSimulationInterval((deltaMs) => {
      this.tick(deltaMs);
    }, Math.round(1000 / CONFIG.SERVER_TICK_HZ));

    this.onMessage(CLIENT_MESSAGES.INTERACT, (client: Client) => {
      const now = Date.now();
      if (this.tryUseLandmark(client.sessionId, now)) {
        return;
      }
      const result = tryInteract(
        this.state,
        client.sessionId,
        now,
        this.lastInteractAt
      );
      if (!result.ok) {
        return;
      }

      if (result.kind === "gather") {
        // 총 개수를 일정하게 유지한다. 캔 자리가 아니라 새 자리에 생긴다.
        const version = this.scheduleVersion;
        this.clock.setTimeout(() => {
          if (version !== this.scheduleVersion) {
            return;
          }
          this.addWood();
        }, CONFIG.WOOD_RESPAWN_MS);
        return;
      }

      const payload: WoodDepositedPayload = {
        nickname: result.nickname,
        amount: result.amount
      };
      this.broadcast(SERVER_MESSAGES.WOOD_DEPOSITED, payload);
    });

    this.onMessage(CLIENT_MESSAGES.BUILD, (client: Client, kind: StructureKind) => {
      this.tryBuild(client.sessionId, kind, Date.now());
    });

    this.onMessage(CLIENT_MESSAGES.SKILL, (client: Client) => {
      const result = tryUseSkill(this.state, client.sessionId, Date.now());
      if (!result.ok) {
        return;
      }
      const payload: SkillCastPayload = { sessionId: client.sessionId, role: result.role };
      this.broadcast(SERVER_MESSAGES.SKILL_CAST, payload);
      for (const enemyId of result.killed) {
        this.enemyProgress.delete(enemyId);
        this.broadcast(SERVER_MESSAGES.ENEMY_HIT, { enemyId, killed: true } satisfies EnemyHitPayload);
      }
    });

    this.onMessage(CLIENT_MESSAGES.VOTE_UPGRADE, (client: Client, upgrade: UpgradeKind) => {
      if (this.state.phase !== "blessing") {
        return;
      }
      const choices = [this.state.upgradeA, this.state.upgradeB, this.state.upgradeC];
      if (!choices.includes(upgrade)) {
        return;
      }
      const player = this.state.players.get(client.sessionId);
      if (player) {
        player.vote = upgrade;
      }
    });

    this.onMessage(CLIENT_MESSAGES.ATTACK, (client: Client) => {
      const result = tryAttack(
        this.state,
        client.sessionId,
        Date.now(),
        this.lastAttackAt
      );
      if (!result.ok) {
        return;
      }

      // 스윙은 맞았든 빗나갔든 보인다.
      const swing: AttackSwungPayload = {
        sessionId: client.sessionId,
        facing: result.facing
      };
      this.broadcast(SERVER_MESSAGES.ATTACK_SWUNG, swing);

      for (const hit of result.hits) {
        const payload: EnemyHitPayload = {
          enemyId: hit.enemyId,
          killed: hit.killed
        };
        this.broadcast(SERVER_MESSAGES.ENEMY_HIT, payload);
        if (hit.killed) {
          this.enemyProgress.delete(hit.enemyId);
        }
      }
    });

    this.onMessage(
      CLIENT_MESSAGES.MOVE,
      (client: Client, payload: MovePayload) => {
        const player = this.state.players.get(client.sessionId);
        if (!player) {
          return;
        }

        // 경직 중에는 서버가 위치를 고정한다. 클라가 정직하면 애초에 안 보내지만,
        // 안 막으면 넉백을 무시하고 계속 밀고 들어올 수 있다.
        if (player.stunnedUntil > Date.now()) {
          return;
        }

        const now = Date.now();
        const previous = this.lastMoveAt.get(client.sessionId) ?? now - 100;
        const result = validateAndApplyMovement(player, payload, now - previous);
        if (result.accepted) {
          this.lastMoveAt.set(client.sessionId, now);
          return;
        }

        // 거부해도 되돌리지 않는다. 클라는 다음 상태 동기화에서 끌려온다.
        console.warn(
          `[room:${this.roomId}] ${player.nickname} 이동 거부: ${result.reason}`
        );
      }
    );
  }

  // ── 사이클 ────────────────────────────────────────────────────────────────

  private scaled(ms: number): number {
    return Math.max(50, Math.round(ms * this.phaseScale));
  }

  private beginDay(): void {
    const version = ++this.scheduleVersion;
    const duration = this.scaled(CONFIG.DAY_DURATION_MS);
    this.state.phase = "day";
    this.state.phaseEndsAt = Date.now() + duration;
    this.refreshLandmarks();

    this.clock.setTimeout(() => {
      if (version !== this.scheduleVersion || this.clients.length === 0) {
        return;
      }
      this.beginDusk();
    }, duration);
  }

  /** 낮이 끝나자마자 적이 나오면 대비할 틈이 없다. 예고 구간을 둔다. */
  private beginDusk(): void {
    const version = ++this.scheduleVersion;
    const duration = this.scaled(CONFIG.NIGHT_WARNING_MS);
    this.state.phase = "dusk";
    this.state.phaseEndsAt = Date.now() + duration;

    this.clock.setTimeout(() => {
      if (version !== this.scheduleVersion || this.clients.length === 0) {
        return;
      }
      this.beginNight();
    }, duration);
  }

  private beginNight(): void {
    const version = ++this.scheduleVersion;
    this.state.phase = "night";
    this.state.phaseEndsAt = 0;
    this.state.nightIndex += 1;
    this.bossPending = this.state.nightIndex % CONFIG.BOSS_NIGHT_INTERVAL === 0;
    this.pendingSpawns =
      waveSize(this.state.nightIndex, this.clients.length) + Number(this.bossPending);
    this.scheduleSpawnBatch(version);
  }

  /** 밤을 넘기면 바로 다음 낮으로 가지 않고, 팀이 이번 판의 방향을 정한다. */
  private beginBlessing(): void {
    const version = ++this.scheduleVersion;
    const rotations: readonly (readonly UpgradeKind[])[] = [
      ["bright", "fury", "thrifty"],
      ["bright", "fury", "mender"],
      ["thrifty", "mender", "bright"]
    ];
    const choices = rotations[(this.state.nightIndex - 1) % rotations.length] ?? rotations[0]!;
    this.state.phase = "blessing";
    this.state.phaseEndsAt = Date.now() + CONFIG.BLESSING_DURATION_MS;
    this.state.upgradeA = choices[0]!;
    this.state.upgradeB = choices[1]!;
    this.state.upgradeC = choices[2]!;
    this.state.players.forEach((player) => {
      player.vote = "";
    });

    this.clock.setTimeout(() => {
      if (version !== this.scheduleVersion || this.clients.length === 0) {
        return;
      }
      this.finishBlessing();
    }, CONFIG.BLESSING_DURATION_MS);
  }

  private finishBlessing(): void {
    const choices = [this.state.upgradeA, this.state.upgradeB, this.state.upgradeC].filter(
      (choice): choice is UpgradeKind => choice.length > 0
    );
    if (choices.length === 0) {
      this.beginDay();
      return;
    }
    const votes = new Map<UpgradeKind, number>();
    for (const choice of choices) {
      votes.set(choice, 0);
    }
    this.state.players.forEach((player) => {
      const vote = player.vote as UpgradeKind;
      if (votes.has(vote)) {
        votes.set(vote, (votes.get(vote) ?? 0) + 1);
      }
    });
    const winner = choices.reduce((best, choice) =>
      (votes.get(choice) ?? 0) > (votes.get(best) ?? 0) ? choice : best
    );
    this.applyUpgrade(winner);
    this.state.upgradeA = "";
    this.state.upgradeB = "";
    this.state.upgradeC = "";
    this.beginDay();
  }

  private applyUpgrade(upgrade: UpgradeKind): void {
    if (upgrade === "bright") {
      this.state.lightBonus += CONFIG.UPGRADE_LIGHT_BONUS;
      return;
    }
    if (upgrade === "fury") {
      this.state.attackBonus += CONFIG.UPGRADE_ATTACK_BONUS;
      return;
    }
    if (upgrade === "thrifty") {
      this.state.fuelPerWoodBonus += CONFIG.UPGRADE_FUEL_PER_WOOD_BONUS;
      return;
    }
    this.state.bonfire.hp = Math.min(
      CONFIG.BONFIRE_MAX_HP,
      this.state.bonfire.hp + CONFIG.UPGRADE_MENDER_HEAL
    );
  }

  /** 웨이브를 한 덩어리로 쏟지 않는다. 나눠 내보내야 막을 여지가 생긴다. */
  private scheduleSpawnBatch(version: number): void {
    if (this.pendingSpawns <= 0) {
      return;
    }
    this.clock.setTimeout(() => {
      if (version !== this.scheduleVersion || this.clients.length === 0) {
        return;
      }
      for (let index = 0; index < CONFIG.ENEMY_SPAWN_BATCH; index += 1) {
        if (this.pendingSpawns <= 0) {
          break;
        }
        if (this.state.enemies.size >= CONFIG.MAX_ENEMIES) {
          break;
        }
        if (this.addEnemy()) {
          this.pendingSpawns -= 1;
        }
      }
      this.scheduleSpawnBatch(version);
    }, CONFIG.ENEMY_SPAWN_INTERVAL_MS);
  }

  private endRound(): void {
    // 번호를 올려 예약된 모든 것(다음 국면, 스폰, 장작 리스폰)을 무효화한다.
    const version = ++this.scheduleVersion;
    this.state.phase = "over";
    // **배속에서 제외한다.** PHASE_SCALE 은 "기다려야 하는 이벤트"를 당기는
    // 장치인데, 이건 결과를 읽는 시간이다. 0.8초로 줄면 결과창이 스쳐 지나간다.
    this.state.phaseEndsAt = Date.now() + CONFIG.ROUND_RESET_DELAY_MS;
    this.state.enemies.clear();
    this.enemyProgress.clear();
    this.pendingSpawns = 0;

    const scores: RoundEndedPayload["scores"] = [];
    this.state.players.forEach((player) => {
      scores.push({ nickname: player.nickname, score: player.score });
    });
    scores.sort((a, b) => b.score - a.score);

    const payload: RoundEndedPayload = { nights: this.state.nightIndex, scores };
    this.broadcast(SERVER_MESSAGES.ROUND_ENDED, payload);
    console.log(
      `[room:${this.roomId}] 라운드 종료 — ${this.state.nightIndex}번째 밤까지 버팀`
    );

    this.clock.setTimeout(() => {
      if (version !== this.scheduleVersion) {
        return;
      }
      this.resetRound();
      if (this.clients.length > 0) {
        this.beginDay();
      }
    }, CONFIG.ROUND_RESET_DELAY_MS);
  }

  /** 방을 처음 만들 때와 라운드가 끝난 뒤에 부른다. 방 자체는 유지된다. */
  private resetRound(): void {
    this.state.bonfire.fuel = CONFIG.FUEL_START;
    this.state.bonfire.hp = CONFIG.BONFIRE_MAX_HP;
    this.state.nightIndex = 0;
    this.state.phase = "day";
    this.state.phaseEndsAt = 0;
    this.state.enemies.clear();
    this.state.woods.clear();
    this.state.landmarks.clear();
    this.state.structures.clear();
    this.enemyProgress.clear();
    this.pendingSpawns = 0;
    this.bossPending = false;
    this.state.materials = 0;
    this.state.lightBonus = 0;
    this.state.attackBonus = 0;
    this.state.fuelPerWoodBonus = 0;
    this.state.upgradeA = "";
    this.state.upgradeB = "";
    this.state.upgradeC = "";

    this.state.players.forEach((player) => {
      player.carrying = 0;
      player.score = 0;
      player.stunnedUntil = 0;
      player.ember = 0;
      player.skillReadyAt = 0;
      player.vote = "";
    });

    for (const position of createWoodPositions(CONFIG.WOOD_NODE_COUNT)) {
      this.addWood(position);
    }
    this.refreshLandmarks();
  }

  private tick(deltaMs: number): void {
    if (this.clients.length === 0 || this.state.phase === "over") {
      return;
    }
    const deltaSeconds = deltaMs / 1000;
    const now = Date.now();

    // 연료는 낮이든 밤이든 계속 준다. 이게 왕복을 멈출 수 없게 만든다.
    this.state.bonfire.fuel = Math.max(
      0,
      this.state.bonfire.fuel - CONFIG.FUEL_DRAIN_PER_SEC * deltaSeconds
    );

    if (this.state.phase === "night") {
      const result = updateEnemies(
        this.state,
        deltaSeconds,
        now,
        this.enemyProgress
      );

      for (const enemyId of result.killed) {
        const payload: EnemyHitPayload = { enemyId, killed: true };
        this.broadcast(SERVER_MESSAGES.ENEMY_HIT, payload);
      }
      if (result.reached > 0) {
        const payload: BonfireDamagedPayload = { hp: this.state.bonfire.hp };
        this.broadcast(SERVER_MESSAGES.BONFIRE_DAMAGED, payload);
      }
      if (result.stuck > 0) {
        console.warn(
          `[room:${this.roomId}] 갇힌 적 ${result.stuck}마리를 치웠습니다.`
        );
      }

      if (this.state.bonfire.hp <= 0) {
        this.endRound();
        return;
      }
      // 밤은 시계가 아니라 **적이 전부 사라져야** 끝난다.
      if (this.pendingSpawns === 0 && this.state.enemies.size === 0) {
        this.beginBlessing();
      }
    }
  }

  // ── 입퇴장 ────────────────────────────────────────────────────────────────

  onJoin(client: Client, options: JoinOptions): void {
    if (!options || !isValidNickname(options.nickname)) {
      throw new Error("닉네임은 문자와 숫자로 2~12자여야 합니다.");
    }

    const playerId = sanitizePlayerId(options.playerId) ?? randomUUID();
    this.playerIds.set(client.sessionId, playerId);

    const spawn =
      PLAYER_START_POINTS[this.joinCounter % PLAYER_START_POINTS.length] ??
      PLAYER_START_POINTS[0]!;
    this.joinCounter += 1;

    const player = new PlayerState();
    player.sessionId = client.sessionId;
    player.nickname = sanitizeNickname(options.nickname);
    player.x = spawn.x;
    player.y = spawn.y;
    player.role = ROLES[(this.joinCounter - 1) % ROLES.length] ?? "warden";
    this.state.players.set(client.sessionId, player);
    this.lastMoveAt.set(client.sessionId, Date.now());

    console.log(
      `[room:${this.roomId}] ${player.nickname} 입장 (${this.clients.length}/${this.maxClients})`
    );

    // 첫 사람이 들어오면 시계가 돈다. 빈 방에서 밤이 지나갈 이유가 없다.
    if (this.clients.length === 1) {
      this.beginDay();
    }
  }

  onLeave(client: Client): void {
    const nickname = this.state.players.get(client.sessionId)?.nickname ?? "player";

    this.state.players.delete(client.sessionId);
    this.lastMoveAt.delete(client.sessionId);
    this.lastInteractAt.delete(client.sessionId);
    this.lastAttackAt.delete(client.sessionId);
    this.lastBuildAt.delete(client.sessionId);
    this.playerIds.delete(client.sessionId);

    console.log(
      `[room:${this.roomId}] ${nickname} 퇴장 (${this.clients.length}/${this.maxClients})`
    );

    // 마지막 사람이 나가면 예약을 전부 무효화하고 처음 상태로 돌린다.
    if (this.clients.length === 0) {
      this.scheduleVersion += 1;
      this.resetRound();
    }
  }

  // ── 개체 생성 ─────────────────────────────────────────────────────────────

  /** 매일 세 곳만 켜서 "가까운 장작만 줍기"가 유일한 최적해가 되지 않게 한다. */
  private refreshLandmarks(): void {
    this.state.landmarks.clear();
    const count = Math.min(3, LANDMARK_DEFINITIONS.length);
    const offset = this.state.nightIndex % LANDMARK_DEFINITIONS.length;
    for (let index = 0; index < count; index += 1) {
      const definition =
        LANDMARK_DEFINITIONS[(offset + index) % LANDMARK_DEFINITIONS.length];
      if (!definition) {
        continue;
      }
      const landmark = new LandmarkState();
      landmark.id = definition.id;
      landmark.kind = definition.kind;
      landmark.x = definition.x;
      landmark.y = definition.y;
      this.state.landmarks.set(landmark.id, landmark);
    }
  }

  /** E 키로 가까운 랜드마크를 먼저 처리한다. 보상과 삭제는 한 서버 tick 안에서 끝난다. */
  private tryUseLandmark(sessionId: string, now: number): boolean {
    if (this.state.phase !== "day") {
      return false;
    }
    const player = this.state.players.get(sessionId);
    if (!player) {
      return false;
    }
    let target: LandmarkState | undefined;
    this.state.landmarks.forEach((landmark) => {
      if (target) {
        return;
      }
      if (Math.hypot(player.x - landmark.x, player.y - landmark.y) <= CONFIG.LANDMARK_RADIUS) {
        target = landmark;
      }
    });
    if (!target) {
      return false;
    }
    const previous = this.lastInteractAt.get(sessionId) ?? 0;
    if (now - previous < CONFIG.INTERACT_COOLDOWN_MS) {
      return true;
    }
    this.lastInteractAt.set(sessionId, now);
    this.state.landmarks.delete(target.id);

    if (target.kind === "chest") {
      player.carrying = Math.min(
        CONFIG.WOOD_CARRY_MAX,
        player.carrying + CONFIG.LANDMARK_WOOD_REWARD
      );
    } else if (target.kind === "ore") {
      this.state.materials += 1;
    } else {
      this.state.bonfire.fuel = Math.min(
        CONFIG.FUEL_MAX,
        this.state.bonfire.fuel + CONFIG.LANDMARK_STATUE_FUEL
      );
    }
    player.ember = Math.min(CONFIG.EMBER_MAX, player.ember + CONFIG.LANDMARK_EMBER_REWARD);
    return true;
  }

  /** 방어물의 종류·비용·위치는 전부 서버에서 확인한다. */
  private tryBuild(sessionId: string, kind: StructureKind, now: number): void {
    if (!STRUCTURE_KINDS.includes(kind) || (this.state.phase !== "day" && this.state.phase !== "dusk")) {
      return;
    }
    const player = this.state.players.get(sessionId);
    if (!player) {
      return;
    }
    const previous = this.lastBuildAt.get(sessionId) ?? 0;
    if (now - previous < CONFIG.INTERACT_COOLDOWN_MS) {
      return;
    }
    this.lastBuildAt.set(sessionId, now);
    if (Math.hypot(player.x - CONFIG.BONFIRE_X, player.y - CONFIG.BONFIRE_Y) > CONFIG.BUILD_RADIUS) {
      return;
    }
    const slot = DEFENSE_SLOTS.find((candidate) => !this.state.structures.has(candidate.id));
    const cost = CONFIG.STRUCTURE_COST[kind];
    if (!slot || player.carrying < cost.wood || this.state.materials < cost.materials) {
      return;
    }
    player.carrying -= cost.wood;
    this.state.materials -= cost.materials;
    const structure = new StructureState();
    structure.id = slot.id;
    structure.kind = kind;
    structure.x = slot.x;
    structure.y = slot.y;
    structure.charges =
      kind === "barricade"
        ? CONFIG.BARRICADE_CHARGES
        : kind === "trap"
          ? CONFIG.TRAP_CHARGES
          : -1;
    this.state.structures.set(structure.id, structure);
  }

  /**
   * 장작 하나를 맵에 놓는다.
   *
   * 자리를 안 주면 현재 놓인 것들을 피해 새로 뽑는다. 60번 다 실패하면 이번
   * 하나는 그냥 없다 — 다음 채집 때 다시 시도되므로 개수는 곧 복구된다.
   */
  private addWood(position?: Point2D): void {
    const existing: Point2D[] = [];
    this.state.woods.forEach((wood) => existing.push({ x: wood.x, y: wood.y }));

    const spot = position ?? sampleWoodPosition(existing);
    if (!spot) {
      console.warn(`[room:${this.roomId}] 장작 자리를 찾지 못했습니다.`);
      return;
    }

    const id = `w${(this.woodCounter += 1)}`;
    const wood = new WoodState();
    wood.id = id;
    wood.x = spot.x;
    wood.y = spot.y;
    this.state.woods.set(id, wood);
  }

  /** 맵 가장자리에 적 하나. 자리를 못 찾으면 false 를 돌려 다음 배치에서 재시도한다. */
  private addEnemy(): boolean {
    const spot = sampleSpawnPoint();
    if (!spot) {
      return false;
    }
    const id = `e${(this.enemyCounter += 1)}`;
    const enemy = new EnemyState();
    enemy.id = id;
    enemy.x = spot.x;
    enemy.y = spot.y;
    enemy.kind = this.nextEnemyKind();
    enemy.hp = CONFIG.ENEMY_STATS[enemy.kind].hp;
    this.state.enemies.set(id, enemy);
    return true;
  }

  private nextEnemyKind(): EnemyKind {
    if (this.bossPending) {
      this.bossPending = false;
      return "boss";
    }
    const roll = (this.enemyCounter + this.state.nightIndex * 3) % 10;
    if (this.state.nightIndex >= 4 && roll < 2) {
      return "leech";
    }
    if (this.state.nightIndex >= 3 && roll < 4) {
      return "brute";
    }
    if (this.state.nightIndex >= 2 && roll < 7) {
      return "runner";
    }
    return "shade";
  }
}
