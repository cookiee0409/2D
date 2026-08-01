import type { Role, StructureKind, UpgradeKind } from "@ember/shared";

function required<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`#${id} 가 문서에 없습니다.`);
  }
  return element as T;
}

/** 시작 화면과 HUD. 게임 로직과 렌더링에서 분리해 둔다. */
export class UIController {
  private readonly start = required("start");
  private readonly hud = required("hud");
  private readonly nickname = required<HTMLInputElement>("nickname");
  private readonly play = required<HTMLButtonElement>("play");
  private readonly status = required("status");
  private readonly hudNickname = required("hud-nickname");
  private readonly hudPlayers = required("hud-players");
  private readonly hudCarrying = required("hud-carrying");
  private readonly hudScore = required("hud-score");
  private readonly hudRole = required("hud-role");
  private readonly hudMaterials = required("hud-materials");
  private readonly hudEmberValue = required("hud-ember-value");
  private readonly hudFuelFill = required("hud-fuel-fill");
  private readonly hudHpFill = required("hud-hp-fill");
  private readonly hudHint = required("hud-hint");
  private readonly hudHintText = required("hud-hint-text");
  private readonly hudPhase = required("hud-phase");
  private readonly hudPhaseText = required("hud-phase-text");
  private readonly result = required("result");
  private readonly resultNights = required("result-nights");
  private readonly resultScores = required("result-scores");
  private readonly resultCountdown = required("result-countdown");
  private readonly camp = required("hud-camp");
  private readonly upgrade = required("upgrade");
  private readonly upgradeChoices = required("upgrade-choices");
  private voteHandler: ((upgrade: UpgradeKind) => void) | undefined;
  private upgradeKey = "";

  onPlay(handler: (nickname: string) => void): void {
    const submit = (): void => {
      const value = this.nickname.value.trim();
      if (value.length < 2) {
        this.setStatus("닉네임은 2자 이상이어야 합니다.", true);
        this.nickname.focus();
        return;
      }
      handler(value);
    };

    this.play.addEventListener("click", submit);
    this.nickname.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        submit();
      }
    });
    this.nickname.focus();
  }

  setBusy(busy: boolean): void {
    this.play.disabled = busy;
    this.play.textContent = busy ? "연결 중…" : "시작";
  }

  setStatus(text: string, error = false): void {
    this.status.textContent = text;
    this.status.classList.toggle("is-error", error);
  }

  enterGame(nickname: string): void {
    this.start.hidden = true;
    this.hud.hidden = false;
    this.hudNickname.textContent = nickname;
    // 입력창에서 포커스를 뺀다. 안 그러면 첫 WASD 가 입력창으로 간다.
    this.nickname.blur();
  }

  setPlayerCount(count: number): void {
    this.hudPlayers.textContent = `${count}명`;
  }

  setCarrying(carrying: number, max: number): void {
    this.hudCarrying.textContent = `장작 ${carrying}/${max}`;
  }

  setScore(score: number): void {
    this.hudScore.textContent = `기여 ${score}`;
  }

  setRole(role: Role): void {
    const labels: Record<Role, string> = {
      warden: "수호자",
      scout: "정찰자",
      carrier: "운반꾼"
    };
    this.hudRole.textContent = labels[role];
  }

  setEmber(ember: number, max: number): void {
    this.hudEmberValue.textContent = String(Math.min(max, Math.max(0, Math.floor(ember))));
  }

  setMaterials(materials: number): void {
    this.hudMaterials.textContent = `광석 ${materials}`;
  }

  /** 연료 게이지. 값은 서버 상태를 그대로 따른다. */
  setFuel(fuel: number, max: number): void {
    const ratio = Math.min(1, Math.max(0, fuel / max));
    this.hudFuelFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    this.hudFuelFill.classList.toggle("is-low", ratio < 0.25);
  }

  /**
   * E 키 안내. `undefined` 면 숨긴다.
   *
   * 클라가 스스로 판단해 띄우지만 **표시용일 뿐**이다. 실제 판정은 서버가
   * 자기가 아는 좌표로 다시 한다.
   */
  setInteractHint(text: string | undefined): void {
    if (!text) {
      this.hudHint.hidden = true;
      return;
    }
    this.hudHintText.textContent = text;
    this.hudHint.hidden = false;
  }

  /** 화톳불 근처에서만 건설 버튼을 보이게 한다. 실제 위치·비용 판정은 서버 몫이다. */
  setCampActions(visible: boolean): void {
    this.camp.hidden = !visible;
  }

  onBuild(handler: (kind: StructureKind) => void): void {
    this.camp.querySelectorAll<HTMLButtonElement>("[data-build]").forEach((button) => {
      button.addEventListener("click", () => {
        const kind = button.dataset.build as StructureKind | undefined;
        if (kind) {
          handler(kind);
        }
      });
    });
  }

  onUpgradeVote(handler: (upgrade: UpgradeKind) => void): void {
    this.voteHandler = handler;
  }

  setBonfireHp(hp: number, max: number): void {
    const ratio = Math.min(1, Math.max(0, hp / max));
    this.hudHpFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    this.hudHpFill.classList.toggle("is-low", ratio < 0.3);
  }

  /** 상단 국면 표시. 낮은 남은 시간, 밤은 남은 적 수를 보여준다. */
  setPhase(text: string, tone: "day" | "dusk" | "night" | "blessing"): void {
    this.hudPhaseText.textContent = text;
    this.hudPhase.classList.toggle("is-dusk", tone === "dusk");
    this.hudPhase.classList.toggle("is-night", tone === "night");
    this.hudPhase.classList.toggle("is-blessing", tone === "blessing");
  }

  showUpgradeChoices(choices: UpgradeKind[], selected: string): void {
    const key = `${choices.join("|")}:${selected}`;
    this.upgrade.hidden = false;
    if (this.upgradeKey === key) {
      return;
    }
    this.upgradeKey = key;
    const labels: Record<UpgradeKind, { title: string; detail: string }> = {
      bright: { title: "환한 불길", detail: "불빛 반경 +12" },
      fury: { title: "분노의 재", detail: "기본 공격 피해 +1" },
      thrifty: { title: "절약의 장작", detail: "장작 연료 효율 +2" },
      mender: { title: "되살리는 불씨", detail: "화톳불 HP +20" }
    };
    this.upgradeChoices.replaceChildren(
      ...choices.map((choice) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "upgrade-choice";
        button.disabled = selected.length > 0;
        button.textContent = `${labels[choice].title} — ${labels[choice].detail}`;
        button.addEventListener("click", () => this.voteHandler?.(choice));
        return button;
      })
    );
  }

  hideUpgradeChoices(): void {
    this.upgrade.hidden = true;
    this.upgradeKey = "";
  }

  showResult(nights: number, scores: { nickname: string; score: number }[]): void {
    this.resultNights.textContent = `${nights}번째 밤까지 버텼습니다.`;
    this.resultScores.replaceChildren(
      ...scores.map((entry) => {
        const item = document.createElement("li");
        const name = document.createElement("span");
        // textContent 로 넣으므로 닉네임에 태그가 있어도 그냥 글자다.
        name.textContent = entry.nickname;
        const value = document.createElement("span");
        value.textContent = String(entry.score);
        item.append(name, value);
        return item;
      })
    );
    this.result.hidden = false;
  }

  setResultCountdown(seconds: number): void {
    this.resultCountdown.textContent = `${seconds}초 뒤 다시 시작합니다…`;
  }

  hideResult(): void {
    this.result.hidden = true;
  }
}
