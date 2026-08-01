import { CONFIG } from "./constants";

/**
 * 연료로부터 불빛 반경을 구한다.
 *
 * **파생값이라 네트워크로 보내지 않는다.** 연료만 동기화하고 양쪽이 이 함수로
 * 같은 값을 얻는다. 둘 다 보내면 언젠가 어긋난다.
 *
 * Phase 4 에서 서버가 "불빛 안의 적에게 초당 피해"를 판정할 때도 이 함수를 쓴다.
 * 클라이언트가 그리는 원과 서버가 재는 원이 같아야 한다.
 */
export function lightRadius(fuel: number, bonus = 0): number {
  const ratio = Math.min(1, Math.max(0, fuel / CONFIG.FUEL_MAX));
  return Math.max(
    CONFIG.LIGHT_RADIUS_MIN,
    CONFIG.LIGHT_RADIUS_MIN +
      ratio * (CONFIG.LIGHT_RADIUS_MAX - CONFIG.LIGHT_RADIUS_MIN) +
      bonus
  );
}
