import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type { Session } from "@supabase/supabase-js";
import TasteSurvey, { type TastePreferences } from "./components/TasteSurvey";
import "./App.css";
import { supabaseClient } from "./lib/supabase";

function App() {
  const client = supabaseClient;
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(Boolean(client));
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (!client) return;

    let active = true;
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        setCheckingSession(false);
      }
    });

    void client.auth.getSession().then(
      ({ data, error }) => {
        if (!active) return;
        if (error) setAuthMessage(`세션 확인 실패: ${error.message}`);
        else setSession(data.session);
        setCheckingSession(false);
      },
      (error: unknown) => {
        if (!active) return;
        setAuthMessage(
          error instanceof Error ? error.message : "세션을 확인하지 못했습니다.",
        );
        setCheckingSession(false);
      },
    );

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [client]);

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;

    setAuthBusy(true);
    setAuthMessage(null);
    try {
      const result =
        authMode === "sign-up"
          ? await client.auth.signUp({ email, password })
          : await client.auth.signInWithPassword({ email, password });

      if (result.error) {
        setAuthMessage(result.error.message);
      } else if (authMode === "sign-up" && !result.data.session) {
        setAuthMessage("가입 요청이 완료되었습니다. 이메일 인증 후 로그인해 주세요.");
      } else {
        setAuthMessage(null);
      }
    } catch (error) {
      setAuthMessage(
        error instanceof Error ? error.message : "인증 요청에 실패했습니다.",
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    if (!client) return;
    setAuthBusy(true);
    setAuthMessage(null);
    try {
      const { error } = await client.auth.signOut();
      if (error) setAuthMessage(`로그아웃 실패: ${error.message}`);
    } catch (error) {
      setAuthMessage(
        error instanceof Error ? error.message : "로그아웃에 실패했습니다.",
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function savePreferences(preferences: TastePreferences) {
    if (!client || !session) {
      throw new Error("로그인 세션을 찾을 수 없습니다. 다시 로그인해 주세요.");
    }

    const { error } = await client.from("taste_preferences").upsert(
      {
        user_id: session.user.id,
        mood: preferences.mood,
        activities: preferences.activities,
        indoor_pref: preferences.indoorPref,
        max_minutes: preferences.maxMinutes,
        source: preferences.source,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );

    if (error) {
      throw new Error(`설문 저장 실패: ${error.message}`);
    }
    setCompleted(true);
  }

  if (!client) {
    return (
      <main className="app-shell">
        <h1>혼자 시간 보내기</h1>
        <section className="app-notice" role="alert">
          <h2>Supabase 설정이 필요합니다</h2>
          <p>
            프로젝트 루트의 <code>.env.local</code>에 Supabase URL과 공개 키를
            설정한 뒤 개발 서버를 다시 시작해 주세요.
          </p>
          <p>
            키 설정 예시는 <code>.env.example</code>을 확인하세요. 서비스 역할
            키는 프론트엔드에 넣지 마세요.
          </p>
        </section>
      </main>
    );
  }

  if (checkingSession) {
    return (
      <main className="app-shell">
        <h1>혼자 시간 보내기</h1>
        <p role="status">Supabase 세션을 확인하고 있습니다...</p>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <h1>혼자 시간 보내기</h1>
      {!session ? (
        <section className="auth-panel">
          <h2>{authMode === "sign-in" ? "로그인" : "회원가입"}</h2>
          <form className="auth-form" onSubmit={handleAuthSubmit}>
            <label>
              이메일
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label>
              비밀번호
              <input
                type="password"
                autoComplete={authMode === "sign-in" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
            <button type="submit" disabled={authBusy}>
              {authBusy
                ? "처리 중..."
                : authMode === "sign-in"
                  ? "로그인"
                  : "회원가입"}
            </button>
          </form>
          <button
            className="auth-toggle"
            type="button"
            onClick={() => {
              setAuthMode(authMode === "sign-in" ? "sign-up" : "sign-in");
              setAuthMessage(null);
            }}
          >
            {authMode === "sign-in" ? "처음이신가요? 회원가입" : "이미 계정이 있나요? 로그인"}
          </button>
          {authMessage && <p role="alert" className="app-error">{authMessage}</p>}
        </section>
      ) : (
        <>
          <div className="app-status">
            <span>{session.user.email}</span>
            <button
              className="sign-out-button"
              type="button"
              disabled={authBusy}
              onClick={() => void handleSignOut()}
            >
              로그아웃
            </button>
          </div>
          {completed ? (
            <section className="app-success" role="status">
              설문 응답이 Supabase에 저장되었습니다.
            </section>
          ) : (
            <TasteSurvey onComplete={savePreferences} />
          )}
        </>
      )}
      {authMessage && session && <p role="alert" className="app-error">{authMessage}</p>}
    </main>
  );
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("앱을 표시할 루트 요소를 찾을 수 없습니다.");
}

createRoot(root).render(<App />);
