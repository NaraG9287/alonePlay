import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Session } from "@supabase/supabase-js";
import TasteSurvey, { type TastePreferences } from "./components/TasteSurvey";
import "./App.css";
import { supabaseClient } from "./lib/supabase";

type EntryMode = "choice" | "guest" | "member";

function App() {
  const client = supabaseClient;
  const [session, setSession] = useState<Session | null>(null);
  const [entryMode, setEntryMode] = useState<EntryMode>("choice");
  const [checkingSession, setCheckingSession] = useState(Boolean(client));
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (!client) return;

    let active = true;
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession) {
        setEntryMode("member");
      } else {
        setEntryMode((current) => current === "member" ? "choice" : current);
        setCompleted(false);
      }
    });

    void client.auth.getSession().then(
      ({ data, error }) => {
        if (!active) return;
        if (error) setAuthMessage(`세션 확인 실패: ${error.message}`);
        else {
          setSession(data.session);
          if (data.session) setEntryMode("member");
        }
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

  async function handleKakaoLogin() {
    if (!client) return;

    setAuthBusy(true);
    setAuthMessage(null);
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: "kakao",
        options: { redirectTo: window.location.origin },
      });
      if (error) setAuthMessage(`카카오 로그인 실패: ${error.message}`);
    } catch (error) {
      setAuthMessage(
        error instanceof Error ? error.message : "카카오 로그인을 시작하지 못했습니다.",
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
    if (entryMode === "guest") {
      setCompleted(true);
      return;
    }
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
      {entryMode === "choice" ? (
        <section className="choice-panel">
          <h2>설문을 시작하기 전에 선택해 주세요</h2>
          <p>로그인하면 설문 응답을 Supabase에 저장할 수 있어요.</p>
          <div className="choice-actions">
            {client ? (
              <button
                className="choice-button choice-button--kakao"
                type="button"
                disabled={authBusy}
                onClick={() => void handleKakaoLogin()}
              >
                {authBusy ? "카카오 로그인으로 이동 중..." : "카카오로 로그인"}
              </button>
            ) : (
              <p role="alert" className="app-error">
                Supabase 설정이 없어 로그인을 사용할 수 없습니다. 비회원으로 진행해 주세요.
              </p>
            )}
            <button
              className="choice-button choice-button--secondary"
              type="button"
              onClick={() => {
                setCompleted(false);
                setEntryMode("guest");
                setAuthMessage(null);
              }}
            >
              비회원으로 이용하기
            </button>
          </div>
          <p className="choice-note">
            비회원으로 진행한 설문 응답은 저장되지 않습니다.
          </p>
          {authMessage && <p role="alert" className="app-error">{authMessage}</p>}
        </section>
      ) : (
        <>
          <div className="app-status">
            <span>
              {entryMode === "guest"
                ? "비회원 이용 중"
                : session?.user.email ?? "카카오 계정으로 로그인됨"}
            </span>
            {entryMode === "guest" ? (
              <button
                className="sign-out-button"
                type="button"
                onClick={() => {
                  setCompleted(false);
                  setEntryMode("choice");
                }}
              >
                처음 화면으로
              </button>
            ) : (
              <button
                className="sign-out-button"
                type="button"
                disabled={authBusy}
                onClick={() => void handleSignOut()}
              >
                로그아웃
              </button>
            )}
          </div>
          {completed ? (
            <section className="app-success" role="status">
              {entryMode === "guest"
                ? "설문이 완료되었습니다. 비회원 응답은 저장되지 않았습니다."
                : "설문 응답이 Supabase에 저장되었습니다."}
            </section>
          ) : (
            <TasteSurvey onComplete={savePreferences} />
          )}
        </>
      )}
    </main>
  );
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("앱을 표시할 루트 요소를 찾을 수 없습니다.");
}

createRoot(root).render(<App />);
