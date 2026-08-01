import { Callbacks, type Room } from "@colyseus/sdk";
import { Graphics, Sprite, Ticker, UPDATE_PRIORITY } from "pixi.js";
import {
  CLIENT_MESSAGES,
  CONFIG,
  PROPS,
  SERVER_MESSAGES,
  assertPropsOnWalls,
  attackBox,
  lightRadius,
  propAnchor,
  type AttackSwungPayload,
  type EnemyHitPayload,
  type Facing,
  type GameState,
  type LandmarkState,
  type Phase,
  type PlayerState,
  type Point2D,
  type Role,
  type RoundEndedPayload,
  type SkillCastPayload,
  type StructureState,
  type WoodDepositedPayload
} from "@ember/shared";
import { EnemyView } from "./entities/EnemyView";
import {
  applyArt,
  heroForSession,
  loadArt,
  type ArtSet
} from "./render/artAssets";
import { exposeDebugHandle } from "./debug";
import { GameConnection } from "./net/GameConnection";
import { resolveServerUrl } from "./net/serverUrl";
import { InputController } from "./player/InputController";
import { LocalPlayerController } from "./player/LocalPlayerController";
import { PlayerView } from "./player/PlayerView";
import { RemotePlayer } from "./player/RemotePlayer";
import { Camera } from "./render/Camera";
import { PixelStage } from "./render/PixelStage";
import { DEBUG_COLOR, createTextures, type GameTextures } from "./render/textures";
import { Nameplates } from "./ui/Nameplates";
import type { UIController } from "./ui/UIController";

const LOCAL_ID = "__local__";

/** 스윙 이펙트가 보이는 시간. 공격 쿨다운보다 짧아야 겹쳐 보이지 않는다. */
const SWING_MS = 120;

/** 국면별 화면 어둡기. dusk 에서 미리 어두워져 밤이 온다는 것이 읽힌다. */
const NIGHT_ALPHA: Record<Phase, number> = {
  day: 0,
  dusk: 0.22,
  night: 0.46,
  blessing: 0.28,
  over: 0.6
};

/** 화톳불 자리는 정적이지만 깊이 정렬에 참여해야 한다(뒤로 걸어갈 수 있다). */
const BONFIRE_ZINDEX = CONFIG.BONFIRE_Y;

export class GameApp {
  private readonly stage = new PixelStage();
  private readonly camera = new Camera();
  private readonly input = new InputController();
  private readonly remotes = new Map<string, RemotePlayer>();
  private readonly woods = new Map<string, Sprite>();
  private readonly enemies = new Map<string, EnemyView>();
  private readonly debugShape = new Graphics();
  /** 화톳불 불빛. 연료에서 파생하므로 매 프레임 다시 그린다. */
  private readonly lightShape = new Graphics();
  /** 밤 색조. 카메라를 따라다녀 화면에 고정된 것처럼 보인다. */
  private readonly nightShade = new Graphics();
  private readonly swingShape = new Graphics();
  private readonly skillShape = new Graphics();
  private readonly swings: { box: ReturnType<typeof attackBox>; until: number }[] = [];
  private readonly skillBursts: { x: number; y: number; color: number; until: number }[] = [];
  private readonly structures = new Map<string, Graphics>();
  private readonly landmarks = new Map<string, Graphics>();
  private nightAlpha = 0;

  private nameplates: Nameplates | undefined;
  private art: ArtSet | undefined;
  private collisionLayer: Sprite | undefined;
  private local: LocalPlayerController | undefined;
  private localView: PlayerView | undefined;
  private room: Room<GameState> | undefined;

  private sendAccumulator = 0;
  private debugVisible = false;
  private playerCount = 0;
  private virtualTime = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly nameplateLayer: HTMLElement,
    private readonly ui: UIController
  ) {}

  async start(nickname: string): Promise<void> {
    await this.stage.init(this.host);
    this.nameplates = new Nameplates(this.nameplateLayer);

    const textures = createTextures(this.stage.app.renderer);
    this.ui.setStatus("에셋을 불러오는 중…");
    const art = await loadArt(this.stage.app.renderer);
    this.art = art;
    this.buildWorld(textures, art);

    this.ui.setStatus("서버에 연결하는 중…");
    const connection = new GameConnection(resolveServerUrl());
    const room = await connection.connect(nickname, ({ attempt, maxAttempts }) => {
      this.ui.setStatus(`재접속 시도 ${attempt}/${maxAttempts}…`, true);
    });
    this.room = room;
    this.ui.onBuild((kind) => room.send(CLIENT_MESSAGES.BUILD, kind));
    this.ui.onUpgradeVote((upgrade) => room.send(CLIENT_MESSAGES.VOTE_UPGRADE, upgrade));

    const me = await this.bindRoom(room);
    this.local = new LocalPlayerController({ x: me.x, y: me.y });
    // 외형은 세션 ID 에서 파생한다. 서버가 정해 주지 않아도 모든 클라이언트가
    // 같은 사람에게 같은 캐릭터를 준다.
    this.localView = new PlayerView(art[heroForSession(room.sessionId)]);
    this.stage.world.addChild(this.localView.sprite);
    this.nameplates.add(LOCAL_ID, me.nickname, true);

    // 첫 프레임부터 카메라를 맞춰 둔다. 안 그러면 한 프레임 동안 (0,0) 이 보인다.
    this.camera.follow(this.local.position);
    this.ui.enterGame(me.nickname);
    this.stage.app.ticker.add(this.tick, this, UPDATE_PRIORITY.HIGH);

    exposeDebugHandle({
      stage: this.stage,
      camera: this.camera,
      local: this.local,
      room,
      step: (frames = 1, msPerFrame = 16) => this.step(frames, msPerFrame),
      samplePixel: (x, y) => this.samplePixel(x, y)
    });
  }

  /** 탭이 숨겨져 rAF 가 멈춰도 루프를 손으로 돌린다. 개발용. */
  private step(frames: number, msPerFrame: number): void {
    const ticker = this.stage.app.ticker;
    for (let index = 0; index < frames; index += 1) {
      this.virtualTime = Math.max(this.virtualTime, performance.now()) + msPerFrame;
      ticker.update(this.virtualTime);
    }
  }

  private async samplePixel(
    x: number,
    y: number
  ): Promise<[number, number, number, number]> {
    const target = this.stage.target;
    if (!target) {
      throw new Error("저해상도 타깃이 아직 없습니다.");
    }
    const output = await this.stage.app.renderer.extract.pixels(target);
    // 범위를 안 보면 인덱스가 다른 행으로 넘어가 엉뚱한 픽셀을 조용히 돌려준다.
    if (x < 0 || y < 0 || x >= output.width || y >= output.height) {
      throw new Error(
        `저해상도 타깃(${output.width}×${output.height}) 밖입니다: (${x}, ${y})`
      );
    }
    const index = (y * output.width + x) * 4;
    return [
      output.pixels[index] ?? 0,
      output.pixels[index + 1] ?? 0,
      output.pixels[index + 2] ?? 0,
      output.pixels[index + 3] ?? 0
    ];
  }

  private buildWorld(textures: GameTextures, art: ArtSet): void {
    const tilemap = new Sprite(textures.tilemap);
    tilemap.zIndex = -1000;
    this.stage.world.addChild(tilemap);

    // 충돌 레이어 오버레이. 첫날에 만들어 두라는 것이 원본의 교훈이다 —
    // 나무 한 그루에 과한 충돌 상자를 둬서 "보이지 않는 벽"을 만든 사고가 있었다.
    const collision = new Sprite(textures.collision);
    collision.zIndex = -900;
    collision.visible = false;
    this.collisionLayer = collision;
    this.stage.world.addChild(collision);

    // 불빛은 바닥 위, 개체 아래. 개체 위에 있으면 캐릭터가 주황색으로 물든다.
    this.lightShape.zIndex = -800;
    this.stage.world.addChild(this.lightShape);

    // 소품은 전부 이미 벽인 2×2 타일 위에만 놓인다. 그래서 "물체가 보이는데
    // 통과된다"거나 "빈 곳인데 막힌다"가 원리적으로 생기지 않는다. 배치가
    // 어긋나면 아래 assert 가 기동 중에 잡는다.
    assertPropsOnWalls();
    for (const placement of PROPS) {
      const sprite = art[placement.art];
      const anchor = propAnchor(placement);
      const prop = new Sprite();
      applyArt(prop, sprite);
      prop.x = anchor.x;
      prop.y = anchor.y;
      prop.zIndex = anchor.y;
      this.stage.world.addChild(prop);
    }

    const bonfire = new Sprite();
    applyArt(bonfire, art.brazier);
    bonfire.x = CONFIG.BONFIRE_X;
    bonfire.y = CONFIG.BONFIRE_Y;
    bonfire.zIndex = BONFIRE_ZINDEX;
    this.stage.world.addChild(bonfire);

    // 스윙은 개체 위에, 밤 색조는 그보다 위에, 디버그는 맨 위에.
    this.swingShape.zIndex = 90_000;
    this.stage.world.addChild(this.swingShape);
    this.skillShape.zIndex = 89_000;
    this.stage.world.addChild(this.skillShape);
    this.nightShade.zIndex = 99_000;
    this.stage.world.addChild(this.nightShade);
    this.debugShape.zIndex = 100_000;
    this.stage.world.addChild(this.debugShape);
  }

  private drawStructure(shape: Graphics, structure: StructureState): void {
    shape.clear();
    shape.x = Math.round(structure.x);
    shape.y = Math.round(structure.y);
    shape.zIndex = Math.round(structure.y);
    if (structure.kind === "barricade") {
      shape.rect(-10, -4, 20, 8).fill({ color: 0x8a5a2b });
      shape.rect(-8, -2, 16, 3).fill({ color: 0xc58a45 });
      return;
    }
    if (structure.kind === "trap") {
      shape.circle(0, 0, 8).fill({ color: 0x6b7588, alpha: 0.8 });
      shape.circle(0, 0, 4).fill({ color: 0xcfd6d8 });
      return;
    }
    shape.circle(0, 0, 9).fill({ color: 0xff8a30, alpha: 0.24 });
    shape.circle(0, 0, 4).fill({ color: 0xffcf65 });
  }

  private drawLandmark(shape: Graphics, landmark: LandmarkState): void {
    const colors: Record<LandmarkState["kind"], number> = {
      chest: 0xffc05c,
      ore: 0x8ecaff,
      statue: 0xd1a8ff
    };
    const color = colors[landmark.kind];
    shape.clear();
    shape.x = Math.round(landmark.x);
    shape.y = Math.round(landmark.y);
    shape.zIndex = Math.round(landmark.y) - 1;
    shape.circle(0, 0, 7).stroke({ color, width: 1, alpha: 0.9 });
    shape.circle(0, 0, 2).fill({ color, alpha: 0.85 });
  }

  private addSkillBurst(position: Point2D, role: Role): void {
    const color: Record<Role, number> = {
      warden: 0xff785e,
      scout: 0x8ecaff,
      carrier: 0xffcf65
    };
    this.skillBursts.push({ x: position.x, y: position.y, color: color[role], until: performance.now() + 420 });
  }

  private drawSkillBursts(): void {
    const now = performance.now();
    while (this.skillBursts.length > 0 && this.skillBursts[0]!.until <= now) {
      this.skillBursts.shift();
    }
    this.skillShape.clear();
    for (const burst of this.skillBursts) {
      const amount = Math.max(0, (burst.until - now) / 420);
      const radius = Math.round(12 + (1 - amount) * 28);
      this.skillShape
        .circle(Math.round(burst.x), Math.round(burst.y), radius)
        .stroke({ color: burst.color, width: 1, alpha: amount });
    }
  }

  /**
   * 상태 콜백을 걸고, 서버가 내 캐릭터를 만들어 줄 때까지 기다린다.
   *
   * 입장 위치는 서버가 정한다. 클라가 스스로 정하면 서버 검증과 어긋난다.
   */
  private bindRoom(room: Room<GameState>): Promise<PlayerState> {
    const callbacks = Callbacks.get(room);

    return new Promise<PlayerState>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error("서버가 내 캐릭터를 만들지 않았습니다."));
      }, 10_000);

      callbacks.onAdd("players", (player, sessionId) => {
        this.playerCount += 1;
        this.ui.setPlayerCount(this.playerCount);

        if (sessionId === room.sessionId) {
          window.clearTimeout(timer);
          resolve(player);
          // 내 **위치**는 내가 예측한다. 서버가 보내는 내 좌표는 무시한다 —
          // 그대로 따라가면 왕복 지연만큼 조작이 늦게 반응한다.
          // 다만 소지 장작과 기여도는 서버만 바꾸므로 그대로 따라간다.
          this.ui.setCarrying(player.carrying, CONFIG.WOOD_CARRY_MAX);
          this.ui.setScore(player.score);
          this.ui.setRole(player.role);
          this.ui.setEmber(player.ember, CONFIG.EMBER_MAX);
          let knownStun = player.stunnedUntil;
          callbacks.onChange(player, () => {
            this.ui.setCarrying(player.carrying, CONFIG.WOOD_CARRY_MAX);
            this.ui.setScore(player.score);
            this.ui.setRole(player.role);
            this.ui.setEmber(player.ember, CONFIG.EMBER_MAX);

            // 넉백은 서버만 아는 사건이다. 값이 **커졌다**는 것만 신호로 쓰고
            // (서버 시각과 내 시계를 비교하지 않는다) 서버 좌표로 끌려간다.
            if (player.stunnedUntil > knownStun) {
              knownStun = player.stunnedUntil;
              this.local?.applyKnockback(
                { x: player.x, y: player.y },
                CONFIG.ENEMY_CONTACT_STUN_MS
              );
            }
          });
          return;
        }

        const art = this.art;
        if (!art) {
          return;
        }
        const remote = new RemotePlayer(art[heroForSession(sessionId)], player);
        this.remotes.set(sessionId, remote);
        this.stage.world.addChild(remote.view.sprite);
        this.nameplates?.add(sessionId, player.nickname, false);

        callbacks.onChange(player, () => {
          remote.sync(player);
        });
      });

      // 장작은 상태 맵만 보면 된다. 생성·소멸 이벤트가 따로 필요 없다 —
      // 서버가 지우면 여기서 사라지고, 그게 곧 "남이 먼저 주웠다"이다.
      callbacks.onAdd("woods", (wood, id) => {
        const art = this.art;
        if (!art || this.woods.has(id)) {
          return;
        }
        const sprite = new Sprite();
        applyArt(sprite, art.log);
        sprite.x = Math.round(wood.x);
        sprite.y = Math.round(wood.y);
        sprite.zIndex = Math.round(wood.y);
        this.woods.set(id, sprite);
        this.stage.world.addChild(sprite);
      });

      callbacks.onRemove("woods", (_wood, id) => {
        const sprite = this.woods.get(id);
        if (!sprite) {
          return;
        }
        this.stage.world.removeChild(sprite);
        sprite.destroy();
        this.woods.delete(id);
      });

      callbacks.onAdd("enemies", (enemy, id) => {
        const art = this.art;
        if (!art || this.enemies.has(id)) {
          return;
        }
        const view = new EnemyView(art.shade, enemy);
        this.enemies.set(id, view);
        this.stage.world.addChild(view.sprite);
        callbacks.onChange(enemy, () => view.sync(enemy));
      });

      callbacks.onRemove("enemies", (_enemy, id) => {
        const view = this.enemies.get(id);
        if (!view) {
          return;
        }
        this.stage.world.removeChild(view.sprite);
        view.destroy();
        this.enemies.delete(id);
      });

      callbacks.onAdd("structures", (structure, id) => {
        if (this.structures.has(id)) {
          return;
        }
        const shape = new Graphics();
        this.drawStructure(shape, structure);
        this.structures.set(id, shape);
        this.stage.world.addChild(shape);
        callbacks.onChange(structure, () => this.drawStructure(shape, structure));
      });

      callbacks.onRemove("structures", (_structure, id) => {
        const shape = this.structures.get(id);
        if (!shape) {
          return;
        }
        this.stage.world.removeChild(shape);
        shape.destroy();
        this.structures.delete(id);
      });

      callbacks.onAdd("landmarks", (landmark, id) => {
        if (this.landmarks.has(id)) {
          return;
        }
        const shape = new Graphics();
        this.drawLandmark(shape, landmark);
        this.landmarks.set(id, shape);
        this.stage.world.addChild(shape);
      });

      callbacks.onRemove("landmarks", (_landmark, id) => {
        const shape = this.landmarks.get(id);
        if (!shape) {
          return;
        }
        this.stage.world.removeChild(shape);
        shape.destroy();
        this.landmarks.delete(id);
      });

      callbacks.listen("bonfire", (bonfire) => {
        callbacks.onChange(bonfire, () => {
          this.ui.setFuel(bonfire.fuel, CONFIG.FUEL_MAX);
          this.ui.setBonfireHp(bonfire.hp, CONFIG.BONFIRE_MAX_HP);
        });
      });

      room.onMessage(
        SERVER_MESSAGES.WOOD_DEPOSITED,
        (payload: WoodDepositedPayload) => {
          console.info(`[game] ${payload.nickname} 장작 ${payload.amount}개 투입`);
        }
      );

      room.onMessage(
        SERVER_MESSAGES.ATTACK_SWUNG,
        (payload: AttackSwungPayload) => {
          // 내 스윙은 키를 누른 순간 이미 그렸다. 메아리를 또 그리지 않는다.
          if (payload.sessionId === room.sessionId) {
            return;
          }
          const other = room.state.players.get(payload.sessionId);
          if (other) {
            this.addSwing({ x: other.x, y: other.y }, payload.facing);
          }
        }
      );

      room.onMessage(SERVER_MESSAGES.ENEMY_HIT, (payload: EnemyHitPayload) => {
        this.enemies.get(payload.enemyId)?.hit();
      });

      room.onMessage(SERVER_MESSAGES.SKILL_CAST, (payload: SkillCastPayload) => {
        const player = room.state.players.get(payload.sessionId);
        if (player) {
          this.addSkillBurst({ x: player.x, y: player.y }, payload.role);
        }
      });

      room.onMessage(SERVER_MESSAGES.ROUND_ENDED, (payload: RoundEndedPayload) => {
        this.ui.showResult(payload.nights, payload.scores);
      });

      callbacks.onRemove("players", (_player, sessionId) => {
        this.playerCount = Math.max(0, this.playerCount - 1);
        this.ui.setPlayerCount(this.playerCount);

        const remote = this.remotes.get(sessionId);
        if (remote) {
          this.stage.world.removeChild(remote.view.sprite);
          remote.destroy();
          this.remotes.delete(sessionId);
        }
        this.nameplates?.remove(sessionId);
      });

      room.onLeave((code) => {
        window.clearTimeout(timer);
        this.stage.app.ticker.remove(this.tick, this);
        this.ui.setStatus(`서버와의 연결이 끊어졌습니다. (코드 ${code})`, true);
      });
    });
  }

  private tick(ticker: Ticker): void {
    // 탭을 오래 비웠다 돌아오면 deltaMS 가 몇 초씩 된다. 그대로 쓰면 한 프레임에
    // 벽을 통과한다. 상한을 둔다.
    const deltaSeconds = Math.min(ticker.deltaMS, 100) / 1000;
    const local = this.local;
    const view = this.localView;
    if (!local || !view) {
      return;
    }

    if (this.input.consumeDebugToggle()) {
      this.debugVisible = !this.debugVisible;
      if (this.collisionLayer) {
        this.collisionLayer.visible = this.debugVisible;
      }
    }

    if (this.input.consumeAction()) {
      // 페이로드가 없다. 무엇을 줍고 어디에 넣을지는 서버가 정한다.
      this.room?.send(CLIENT_MESSAGES.INTERACT, {});
    }
    if (this.input.consumeAttack() && !local.stunned) {
      this.room?.send(CLIENT_MESSAGES.ATTACK, {});
      // 내 스윙은 즉시 그린다. 왕복을 기다리면 손맛이 죽는다.
      // 적이 죽는 것은 서버 상태를 보고 나서다 — 미리 지우지 않는다.
      this.addSwing(local.position, local.facing);
    }
    if (this.input.consumeSkill() && !local.stunned) {
      this.room?.send(CLIENT_MESSAGES.SKILL);
    }

    local.update(this.input, deltaSeconds);
    view.draw(local.position, local.facing, local.moveState, deltaSeconds);
    this.drawLight();
    this.updateHint(local.position);

    for (const remote of this.remotes.values()) {
      remote.update(deltaSeconds);
    }
    for (const enemy of this.enemies.values()) {
      enemy.update(deltaSeconds);
    }

    this.camera.follow(local.position);
    this.stage.world.x = -this.camera.x;
    this.stage.world.y = -this.camera.y;

    this.drawSwings();
    this.drawSkillBursts();
    this.drawNight(deltaSeconds);
    this.updatePhaseHud();
    this.drawDebug(local.position);
    this.placeNameplates(local.position);
    this.sendMove(local, deltaSeconds);
    this.stage.renderWorld();
  }

  /**
   * 화톳불 불빛.
   *
   * 반경은 연료에서 **파생**한다(`lightRadius`). 서버가 반경을 보내지 않는
   * 이유이자, Phase 4 에서 서버가 "불빛 안의 적"을 판정할 때 같은 함수를 쓰는
   * 이유다 — 그려진 원과 판정하는 원이 어긋나면 안 된다.
   */
  private drawLight(): void {
    const fuel = this.room?.state.bonfire.fuel ?? 0;
    const state = this.room?.state;
    let beaconCount = 0;
    state?.structures.forEach((structure) => {
      if (structure.kind === "beacon") {
        beaconCount += 1;
      }
    });
    // 반경도 정수로 스냅한다. 소수면 원 가장자리가 매 프레임 떤다.
    const radius = Math.round(
      lightRadius(
        fuel,
        (state?.lightBonus ?? 0) + beaconCount * CONFIG.BEACON_LIGHT_BONUS
      )
    );

    this.lightShape.clear();
    this.lightShape
      .circle(CONFIG.BONFIRE_X, CONFIG.BONFIRE_Y, radius)
      .fill({ color: 0xff9d3c, alpha: 0.14 });
    this.lightShape
      .circle(CONFIG.BONFIRE_X, CONFIG.BONFIRE_Y, Math.round(radius * 0.55))
      .fill({ color: 0xffc46b, alpha: 0.12 });
  }

  private addSwing(position: Point2D, facing: Facing): void {
    // 서버가 판정에 쓰는 것과 **같은 함수**로 모양을 만든다. 보이는 범위와
    // 맞는 범위가 어긋나면 "분명 맞았는데 안 맞았다"가 된다.
    this.swings.push({
      box: attackBox(position, facing),
      until: performance.now() + SWING_MS
    });
  }

  private drawSwings(): void {
    const now = performance.now();
    while (this.swings.length > 0 && this.swings[0]!.until <= now) {
      this.swings.shift();
    }
    this.swingShape.clear();
    for (const swing of this.swings) {
      this.swingShape
        .rect(
          Math.round(swing.box.x),
          Math.round(swing.box.y),
          Math.round(swing.box.w),
          Math.round(swing.box.h)
        )
        .fill({ color: 0xfff0c0, alpha: 0.35 });
    }
  }

  /**
   * 밤 색조.
   *
   * 셰이더가 아니라 반투명 사각형 하나다(기획서 §14). 카메라를 따라 옮겨
   * 화면에 고정된 것처럼 보이게 한다.
   */
  private drawNight(deltaSeconds: number): void {
    const phase = (this.room?.state.phase ?? "day") as Phase;
    const target = NIGHT_ALPHA[phase] ?? 0;
    // 국면이 바뀔 때 뚝 끊기지 않게 감쇠로 따라간다.
    const amount = Math.min(1, 1 - Math.pow(1 - 0.08, deltaSeconds * 60));
    this.nightAlpha += (target - this.nightAlpha) * amount;

    this.nightShade.clear();
    if (this.nightAlpha <= 0.004) {
      return;
    }
    this.nightShade
      .rect(this.camera.x, this.camera.y, CONFIG.RENDER_W, CONFIG.RENDER_H)
      .fill({ color: 0x0a1030, alpha: this.nightAlpha });
  }

  private updatePhaseHud(): void {
    const state = this.room?.state;
    if (!state) {
      return;
    }
    const phase = state.phase as Phase;

    if (phase === "over") {
      const left = Math.max(0, Math.ceil((state.phaseEndsAt - Date.now()) / 1000));
      this.ui.setResultCountdown(left);
      this.ui.setPhase("화톳불이 꺼졌다", "night");
      return;
    }

    this.ui.hideResult();
    this.ui.setMaterials(state.materials);
    if (phase === "blessing") {
      const me = state.players.get(this.room?.sessionId ?? "");
      const choices = [state.upgradeA, state.upgradeB, state.upgradeC].filter(
        (choice): choice is "bright" | "fury" | "thrifty" | "mender" => choice.length > 0
      );
      this.ui.showUpgradeChoices(choices, me?.vote ?? "");
      const left = Math.max(0, Math.ceil((state.phaseEndsAt - Date.now()) / 1000));
      this.ui.setPhase(`축복 선택 · ${left}초`, "blessing");
      return;
    }
    this.ui.hideUpgradeChoices();
    if (phase === "night") {
      this.ui.setPhase(`밤 ${state.nightIndex} · 남은 적 ${state.enemies.size}`, "night");
      return;
    }
    const left = Math.max(0, Math.ceil((state.phaseEndsAt - Date.now()) / 1000));
    if (phase === "dusk") {
      this.ui.setPhase(`해가 진다… ${left}초`, "dusk");
      return;
    }
    this.ui.setPhase(`낮 · ${left}초`, "day");
  }

  /**
   * E 키 안내 문구.
   *
   * 클라가 스스로 거리를 재지만 **표시용일 뿐**이다. 실제 판정은 서버가 자기가
   * 아는 좌표로 다시 하므로, 여기가 틀려도 치트가 되지 않는다.
   */
  private updateHint(position: Point2D): void {
    const room = this.room;
    if (!room) {
      return;
    }
    const me = room.state.players.get(room.sessionId);
    const toBonfire = Math.hypot(
      position.x - CONFIG.BONFIRE_X,
      position.y - CONFIG.BONFIRE_Y
    );
    const canBuild =
      (room.state.phase === "day" || room.state.phase === "dusk") &&
      toBonfire <= CONFIG.BUILD_RADIUS;
    this.ui.setCampActions(canBuild);
    if (toBonfire <= CONFIG.DEPOSIT_RADIUS) {
      this.ui.setInteractHint(
        me && me.carrying > 0 ? "화톳불에 넣기" : "장작을 모아 오세요"
      );
      return;
    }

    let landmarkText: string | undefined;
    room.state.landmarks.forEach((landmark) => {
      if (landmarkText) {
        return;
      }
      if (Math.hypot(position.x - landmark.x, position.y - landmark.y) <= CONFIG.LANDMARK_RADIUS) {
        const names: Record<LandmarkState["kind"], string> = {
          chest: "보급 상자 열기",
          ore: "광맥 채굴",
          statue: "석상에 기도"
        };
        landmarkText = names[landmark.kind];
      }
    });
    if (landmarkText) {
      this.ui.setInteractHint(landmarkText);
      return;
    }

    if (me && me.carrying >= CONFIG.WOOD_CARRY_MAX) {
      this.ui.setInteractHint(undefined);
      return;
    }

    let near = false;
    room.state.woods.forEach((wood) => {
      if (near) {
        return;
      }
      near =
        Math.hypot(position.x - wood.x, position.y - wood.y) <=
        CONFIG.GATHER_RADIUS;
    });
    this.ui.setInteractHint(near ? "장작 줍기" : undefined);
  }

  /**
   * 실제 충돌 원을 그린다.
   *
   * 타일 오버레이만으로는 "충돌체가 비주얼보다 크다"를 못 잡는다. 반지름을
   * 눈으로 봐야 한다.
   */
  private drawDebug(position: { x: number; y: number }): void {
    this.debugShape.clear();
    if (!this.debugVisible) {
      return;
    }
    this.debugShape
      .circle(Math.round(position.x), Math.round(position.y), CONFIG.PLAYER_RADIUS)
      .stroke({ color: DEBUG_COLOR, width: 1, alignment: 0 });
  }

  private placeNameplates(localPosition: { x: number; y: number }): void {
    const plates = this.nameplates;
    if (!plates) {
      return;
    }
    const { scale, offsetX, offsetY } = this.stage;
    plates.place(LOCAL_ID, localPosition, this.camera, scale, offsetX, offsetY);
    for (const [sessionId, remote] of this.remotes) {
      plates.place(
        sessionId,
        remote.renderPosition,
        this.camera,
        scale,
        offsetX,
        offsetY
      );
    }
  }

  private sendMove(local: LocalPlayerController, deltaSeconds: number): void {
    const room = this.room;
    if (!room) {
      return;
    }
    this.sendAccumulator += deltaSeconds;
    const interval = 1 / CONFIG.MOVE_SEND_HZ;
    if (this.sendAccumulator < interval) {
      return;
    }
    // -= 가 아니라 %= : 프레임이 밀려도 보낼 것이 쌓이지 않는다.
    this.sendAccumulator %= interval;
    room.send(CLIENT_MESSAGES.MOVE, local.snapshot());
  }
}
