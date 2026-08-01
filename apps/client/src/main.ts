import "./style.css";
import { assertMapShape } from "@ember/shared";
import { GameApp } from "./GameApp";
import { UIController } from "./ui/UIController";

// 맵 원본이 상수와 어긋나면 여기서 죽는다. 서버와 같은 검사를 클라도 한다.
assertMapShape();

const host = document.getElementById("stage");
const nameplateLayer = document.getElementById("nameplates");
if (!host || !nameplateLayer) {
  throw new Error("#stage 또는 #nameplates 가 문서에 없습니다.");
}

const ui = new UIController();
let starting = false;

ui.onPlay((nickname) => {
  if (starting) {
    return;
  }
  starting = true;
  ui.setBusy(true);
  ui.setStatus("");

  const app = new GameApp(host, nameplateLayer, ui);
  app.start(nickname).catch((error: unknown) => {
    starting = false;
    ui.setBusy(false);
    const message =
      error instanceof Error ? error.message : "알 수 없는 오류가 발생했습니다.";
    ui.setStatus(message, true);
    console.error("[client] 시작 실패", error);
  });
});
