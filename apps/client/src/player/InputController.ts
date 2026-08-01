import type { Facing } from "@ember/shared";

const DIRECTION_KEYS: Readonly<Record<string, Facing>> = {
  KeyW: "up",
  KeyS: "down",
  KeyA: "left",
  KeyD: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right"
};

/** 브라우저 기본 동작(스크롤·도움말)이 있는 키. 눌린 김에 화면이 움직이면 안 된다. */
const SWALLOW = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  "F1"
]);

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement
  );
}

/**
 * 키 입력. 원본에서 실제로 밟았던 함정 세 개를 여기서 전부 막는다.
 *
 *  (1) 입력창에 타이핑하는 동안 캐릭터가 걷는다
 *  (2) 키를 누르고 있으면 OS 가 repeat 이벤트를 쏴서 단발 동작이 연발된다
 *  (3) 알트탭하면 keyup 이 안 와서 창으로 돌아왔을 때 계속 걷고 있다
 */
export class InputController {
  private readonly pressed = new Set<string>();
  /** 눌린 순서. 마지막에 누른 방향이 facing 이 된다. */
  private readonly facingOrder: Facing[] = [];
  private debugQueued = false;
  private actionQueued = false;
  private attackQueued = false;
  private skillQueued = false;

  constructor(private readonly target: Window = window) {
    this.target.addEventListener("keydown", this.onKeyDown);
    this.target.addEventListener("keyup", this.onKeyUp);
    this.target.addEventListener("blur", this.clear);
  }

  dispose(): void {
    this.target.removeEventListener("keydown", this.onKeyDown);
    this.target.removeEventListener("keyup", this.onKeyUp);
    this.target.removeEventListener("blur", this.clear);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // (1) 타이핑 중에는 아무것도 받지 않고, 눌린 키도 비운다. 비우지 않으면
    //     W 를 누른 채 입력창을 열었을 때 계속 걷는다.
    if (isTyping(event.target)) {
      this.clear();
      return;
    }

    if (SWALLOW.has(event.code)) {
      event.preventDefault();
    }

    // (2) 한 번 눌러 한 번 발동하는 키는 repeat 을 흘려보낸다.
    if (event.repeat) {
      return;
    }

    this.pressed.add(event.code);

    const facing = DIRECTION_KEYS[event.code];
    if (facing && !this.facingOrder.includes(facing)) {
      this.facingOrder.push(facing);
    }
    if (event.code === "F1") {
      this.debugQueued = true;
    }
    if (event.code === "KeyE") {
      this.actionQueued = true;
    }
    if (event.code === "Space") {
      this.attackQueued = true;
    }
    if (event.code === "KeyQ") {
      this.skillQueued = true;
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.pressed.delete(event.code);

    const facing = DIRECTION_KEYS[event.code];
    // 같은 방향을 가리키는 키가 아직 눌려 있으면(W 와 ↑) 방향을 유지한다.
    if (facing && !this.isHeld(facing)) {
      const index = this.facingOrder.indexOf(facing);
      if (index >= 0) {
        this.facingOrder.splice(index, 1);
      }
    }
  };

  // (3) 창을 벗어나면 keyup 이 오지 않는다.
  private readonly clear = (): void => {
    this.pressed.clear();
    this.facingOrder.length = 0;
  };

  private isHeld(facing: Facing): boolean {
    for (const code of this.pressed) {
      if (DIRECTION_KEYS[code] === facing) {
        return true;
      }
    }
    return false;
  }

  get horizontal(): number {
    return Number(this.isHeld("right")) - Number(this.isHeld("left"));
  }

  /** 주의: 2D 는 화면 아래가 +y 다. 3D 원본과 부호가 반대다. */
  get vertical(): number {
    return Number(this.isHeld("down")) - Number(this.isHeld("up"));
  }

  get running(): boolean {
    return this.pressed.has("ShiftLeft") || this.pressed.has("ShiftRight");
  }

  /** 마지막으로 누른 방향. 아무것도 안 눌렀으면 undefined — 호출자가 직전 값을 유지한다. */
  get facing(): Facing | undefined {
    return this.facingOrder[this.facingOrder.length - 1];
  }

  /** 한 번 누른 것을 한 번만 소비한다. 프레임 경계에서 입력이 씹히지 않는다. */
  consumeDebugToggle(): boolean {
    const queued = this.debugQueued;
    this.debugQueued = false;
    return queued;
  }

  /** E 키(채집 / 화톳불 투입). 같은 이유로 큐에 담았다가 한 번만 꺼낸다. */
  consumeAction(): boolean {
    const queued = this.actionQueued;
    this.actionQueued = false;
    return queued;
  }

  /** Space(공격). 눌러 두어도 연발되지 않는다 — repeat 을 위에서 걸렀다. */
  consumeAttack(): boolean {
    const queued = this.attackQueued;
    this.attackQueued = false;
    return queued;
  }

  /** Q(역할 스킬). 스킬의 대상과 비용은 서버가 판정한다. */
  consumeSkill(): boolean {
    const queued = this.skillQueued;
    this.skillQueued = false;
    return queued;
  }
}
