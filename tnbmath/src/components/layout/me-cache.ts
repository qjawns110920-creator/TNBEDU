// 지금 로그인한 계정 정보를 한 번만 받아 두고 같이 쓴다.
// (예전에는 위쪽 막대와 왼쪽 메뉴가 화면을 옮길 때마다 따로따로 서버에 물어봐서 매번 두 번씩 기다렸다)
export interface Me {
  id: string;
  username: string;
  role: "admin" | "teacher";
}

let cached: Promise<Me | null> | null = null;

export function loadMe(): Promise<Me | null> {
  if (!cached) {
    cached = fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d: { user?: Me | null }) => {
        const me = d.user ?? null;
        if (!me) cached = null; // 로그인 전이면 기억하지 않는다(로그인 뒤 다시 묻게)
        return me;
      })
      .catch(() => {
        cached = null;
        return null;
      });
  }
  return cached;
}

// 로그아웃할 때 지운다(다른 계정으로 다시 들어와도 예전 정보가 남지 않게)
export function clearMe() {
  cached = null;
}
