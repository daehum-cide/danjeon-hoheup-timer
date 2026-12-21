/* 9장: 회원/조식 일지 — Supabase 클라이언트.
 * URL과 anon key는 공개값이라 코드에 직접 둔다. 데이터 보호는 서버의 RLS 정책이 담당한다. */
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://tyltufzjzzislepewpcl.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR5bHR1Znpqenppc2xlcGV3cGNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc1NzQwMDYsImV4cCI6MjExMzE1MDAwNn0.SkBRpD76agby6y2g2qF3moapnlgtVHfPb5RPEVQT8gU";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* 세션이 바뀔 때마다(로그인/로그아웃/초기 로드) callback(session)을 호출한다 */
export function onAuthChange(callback) {
  supabase.auth.getSession().then(({ data }) => callback(data.session));
  supabase.auth.onAuthStateChange((_event, session) => callback(session));
}

export function signIn(email, password) {
  return supabase.auth.signInWithPassword({ email, password });
}

export function signUp(email, password) {
  return supabase.auth.signUp({ email, password });
}

export function signOut() {
  return supabase.auth.signOut();
}

export function requestPasswordReset(email) {
  return supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${location.origin}${location.pathname.replace(/index\.html$/, "")}auth-callback.html`,
  });
}
