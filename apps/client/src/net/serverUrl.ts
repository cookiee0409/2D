/**
 * 접속할 서버 주소.
 *
 * 코드에 직접 쓰지 않는다. 배포하면 클라(정적 호스팅)와 서버(WS 호스팅)가 서로
 * 다른 도메인에 있게 되므로 빌드 시점 환경변수로 받아야 한다.
 * 값이 없으면 개발 중이라 보고 현재 호스트의 2567 포트로 추정한다.
 */
export function resolveServerUrl(): string {
  const configured = import.meta.env.VITE_SERVER_URL;
  if (typeof configured === "string" && configured.trim().length > 0) {
    return configured.trim();
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.hostname}:2567`;
}
