export function sanitizeNickname(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}_ -]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 12);
}

export function isValidNickname(raw: string): boolean {
  const nickname = sanitizeNickname(raw);
  return nickname.length >= 2 && nickname.length <= 12;
}

/**
 * 브라우저가 보낸 신원을 다듬는다.
 *
 * 저장소의 키가 되므로 아무 문자열이나 받으면 안 된다. 경로 문자나 아주 긴
 * 문자열이 키로 들어가면 저장 구현에 따라 골치가 된다. 형식이 안 맞으면
 * undefined 를 돌려주고, 서버는 그때 새로 발급한다.
 */
export function sanitizePlayerId(raw: unknown): string | undefined {
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  return /^[A-Za-z0-9_-]{8,64}$/.test(trimmed) ? trimmed : undefined;
}
