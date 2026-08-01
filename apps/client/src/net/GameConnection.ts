import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, type GameState } from "@ember/shared";
import { getPlayerId } from "./playerId";

/**
 * 피보나치로 늘리다 13초에서 멈춘다.
 *
 * 무한히 늘리면 사용자가 포기하고, 고정 간격이면 서버가 죽었을 때 돌아온 전원이
 * 동시에 두드린다.
 */
const RETRY_DELAYS_MS = [2_000, 3_000, 5_000, 8_000, 13_000, 13_000, 13_000];

export interface ConnectionRetry {
  attempt: number;
  maxAttempts: number;
  delayMs: number;
}

export class GameConnection {
  private readonly client: Client;

  constructor(serverUrl: string) {
    this.client = new Client(serverUrl);
  }

  async connect(
    nickname: string,
    onRetry?: (progress: ConnectionRetry) => void
  ): Promise<Room<GameState>> {
    const maxAttempts = RETRY_DELAYS_MS.length + 1;
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await this.client.joinOrCreate<GameState>(ROOM_NAME, {
          nickname,
          playerId: getPlayerId()
        });
      } catch (error) {
        lastError = error;
        const delayMs = RETRY_DELAYS_MS[attempt - 1];
        if (delayMs === undefined) {
          break;
        }
        onRetry?.({ attempt, maxAttempts, delayMs });
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, delayMs);
        });
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("서버에 연결할 수 없습니다.");
  }
}
