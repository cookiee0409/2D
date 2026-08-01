import { defineRoom, defineServer } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME, assertMapShape } from "@ember/shared";
import { GameRoom } from "./rooms/GameRoom";

type JsonResponse = {
  json(body: Record<string, string>): void;
  status(code: number): JsonResponse;
};

// 맵 원본이 상수와 어긋나면 여기서 죽는다. 방이 열린 뒤에 발견하면 늦다.
assertMapShape();

/**
 * 열 포트.
 *
 * 배포 환경(Render 등)은 PORT 를 주입하므로 그걸 따른다. 다만 개발 중에는
 * 셸이나 실행 도구가 PORT 를 이미 들고 있을 수 있고, 그러면 Vite 와 같은 포트를
 * 잡아 조용히 충돌한다. 그래서 `--port` 플래그를 가장 우선한다 — dev 스크립트가
 * 이걸 넘겨 개발 포트를 고정한다. (Windows 에서는 `PORT=x cmd` 형태를 쓸 수
 * 없어서 환경변수 대신 인자로 받는다.)
 */
function resolvePort(): number {
  const flagIndex = process.argv.indexOf("--port");
  const fromFlag = flagIndex >= 0 ? process.argv[flagIndex + 1] : undefined;
  const parsed = Number.parseInt(fromFlag ?? process.env.PORT ?? "2567", 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65_536 ? parsed : 2567;
}

const port = resolvePort();

const server = defineServer({
  transport: new WebSocketTransport(),
  express: (app) => {
    app.get("/", (_request: unknown, response: JsonResponse) => {
      response.json({ name: "Emberwatch server", status: "ok" });
    });
    // 배포 헬스체크. 첫날에 만들어 두라는 것이 원본의 교훈이다.
    app.get("/health", (_request: unknown, response: JsonResponse) => {
      response.status(200).json({ status: "ok" });
    });
  },
  rooms: {
    [ROOM_NAME]: defineRoom(GameRoom)
  }
});

await server.listen(port);
console.log(`[server] Emberwatch listening on http://localhost:${port}`);
