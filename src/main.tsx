import { useState } from "react";
import { createRoot } from "react-dom/client";
import TasteSurvey from "./components/TasteSurvey";

function App() {
  const [completed, setCompleted] = useState(false);

  return (
    <main>
      <h1>혼자 시간 보내기</h1>
      {completed ? (
        <p>취향 설문이 완료되었습니다.</p>
      ) : (
        <TasteSurvey
          onComplete={(preferences) => {
            console.log(preferences);
            setCompleted(true);
          }}
        />
      )}
    </main>
  );
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("앱을 표시할 루트 요소를 찾을 수 없습니다.");
}

createRoot(root).render(<App />);
