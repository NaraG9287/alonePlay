/// <reference types="vite/client" />

import { useState } from "react";
import "./TasteSurvey.css";

export type Activity = "book" | "karaoke" | "park" | "cafe" | "exhibit" | "game";

export interface TastePreferences {
  mood: "quiet" | "active" | "fun";
  activities: Activity[];
  indoorPref: "indoor" | "outdoor" | "any";
  maxMinutes: 30 | 60 | 120 | 180;
  source: "quick" | "detailed";
}

interface TasteSurveyProps {
  initialValues?: Partial<TastePreferences>;
  onComplete: (prefs: TastePreferences) => void | Promise<void>;
}

interface Option<T extends string | number> {
  value: T;
  label: string;
}

const MOOD_OPTIONS: Option<TastePreferences["mood"]>[] = [
  { value: "quiet", label: "조용히 있고 싶어요" },
  { value: "active", label: "몸을 움직이고 싶어요" },
  { value: "fun", label: "뭔가 즐기고 싶어요" },
];

const ACTIVITY_OPTIONS: Option<Activity>[] = [
  { value: "book", label: "책·서점" },
  { value: "karaoke", label: "노래" },
  { value: "park", label: "산책·공원" },
  { value: "cafe", label: "카페" },
  { value: "exhibit", label: "전시·공연" },
  { value: "game", label: "게임·방탈출" },
];

const INDOOR_OPTIONS: Option<TastePreferences["indoorPref"]>[] = [
  { value: "indoor", label: "실내가 좋아요" },
  { value: "outdoor", label: "야외가 좋아요" },
  { value: "any", label: "상관없어요" },
];

const TIME_OPTIONS: Option<TastePreferences["maxMinutes"]>[] = [
  { value: 30, label: "30분" },
  { value: 60, label: "1시간" },
  { value: 120, label: "2시간" },
  { value: 180, label: "3시간 이상" },
];

// 빠른 시작에서 기분별 기본 활동을 채웁니다.
const QUICK_ACTIVITIES: Record<TastePreferences["mood"], Activity[]> = {
  quiet: ["book", "cafe"],
  active: ["park"],
  fun: ["karaoke", "game", "exhibit"],
};

interface SingleChoiceProps<T extends string | number> {
  title: string;
  options: Option<T>[];
  selected: T | undefined;
  onSelect: (value: T) => void;
}

function SingleChoiceQuestion<T extends string | number>({
  title,
  options,
  selected,
  onSelect,
}: SingleChoiceProps<T>) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="taste-survey__options">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={selected === option.value ? "option option--selected" : "option"}
            aria-pressed={selected === option.value}
            onClick={() => onSelect(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
}

function MoodQuestion({
  value,
  onSelect,
}: {
  value: TastePreferences["mood"] | undefined;
  onSelect: (value: TastePreferences["mood"]) => void;
}) {
  return (
    <SingleChoiceQuestion
      title="지금 기분은 어떤가요?"
      options={MOOD_OPTIONS}
      selected={value}
      onSelect={onSelect}
    />
  );
}

function ActivityQuestion({
  selected,
  onToggle,
}: {
  selected: Activity[];
  onToggle: (value: Activity) => void;
}) {
  return (
    <section>
      <h2>어떤 활동을 좋아하나요?</h2>
      <p>최대 3개까지 선택해 주세요.</p>
      <div className="taste-survey__options">
        {ACTIVITY_OPTIONS.map((option) => {
          const isSelected = selected.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              className={isSelected ? "option option--selected" : "option"}
              aria-pressed={isSelected}
              disabled={!isSelected && selected.length >= 3}
              onClick={() => onToggle(option.value)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function IndoorQuestion({
  value,
  onSelect,
}: {
  value: TastePreferences["indoorPref"] | undefined;
  onSelect: (value: TastePreferences["indoorPref"]) => void;
}) {
  return (
    <SingleChoiceQuestion
      title="실내와 야외 중 어디가 좋나요?"
      options={INDOOR_OPTIONS}
      selected={value}
      onSelect={onSelect}
    />
  );
}

function TimeQuestion({
  value,
  onSelect,
}: {
  value: TastePreferences["maxMinutes"] | undefined;
  onSelect: (value: TastePreferences["maxMinutes"]) => void;
}) {
  return (
    <SingleChoiceQuestion
      title="시간이 얼마나 남았나요?"
      options={TIME_OPTIONS}
      selected={value}
      onSelect={onSelect}
    />
  );
}

export default function TasteSurvey({ initialValues, onComplete }: TasteSurveyProps) {
  const [step, setStep] = useState(1);
  const [detailed, setDetailed] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [mood, setMood] = useState<TastePreferences["mood"] | undefined>(
    initialValues?.mood,
  );
  const [activities, setActivities] = useState<Activity[]>(() => {
    const initialActivities = initialValues?.activities ?? [];
    if (initialActivities.length > 3 || new Set(initialActivities).size !== initialActivities.length) {
      throw new Error("초기 활동은 중복 없이 최대 3개까지 선택할 수 있습니다.");
    }
    return [...initialActivities];
  });
  const [indoorPref, setIndoorPref] = useState<TastePreferences["indoorPref"] | undefined>(
    initialValues?.indoorPref,
  );
  const [maxMinutes, setMaxMinutes] = useState<TastePreferences["maxMinutes"] | undefined>(
    initialValues?.maxMinutes,
  );

  const canContinue = [
    mood !== undefined,
    activities.length > 0,
    indoorPref !== undefined,
    maxMinutes !== undefined,
  ][step - 1];

  function toggleActivity(value: Activity) {
    setActivities((current) => {
      if (current.includes(value)) {
        return current.filter((activity) => activity !== value);
      }
      return current.length < 3 ? [...current, value] : current;
    });
  }

  async function submitPreferences(preferences: TastePreferences) {
    if (completed || saving) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await onComplete(preferences);
      setCompleted(true);
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "설문 응답을 저장하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  }

  function handleNext() {
    if (completed || saving || !canContinue) return;
    if (step < 4) {
      setStep(step + 1);
      return;
    }
    if (mood === undefined || activities.length === 0 || indoorPref === undefined || maxMinutes === undefined) {
      throw new Error("모든 질문에 답해야 합니다.");
    }
    void submitPreferences({
      mood,
      activities: [...activities],
      indoorPref,
      maxMinutes,
      source: "detailed",
    });
  }

  function handleQuickStart() {
    if (completed || saving || mood === undefined) return;
    void submitPreferences({
      mood,
      activities: [...QUICK_ACTIVITIES[mood]],
      indoorPref: "any",
      maxMinutes: 60,
      source: "quick",
    });
  }

  function startDetailed() {
    setDetailed(true);
    if (mood !== undefined) setStep(2);
  }

  return (
    <div className="taste-survey">
      {detailed && (
        <p className="taste-survey__progress" aria-live="polite">
          {step} / 4
        </p>
      )}
      <fieldset disabled={completed || saving}>
        {step === 1 && <MoodQuestion value={mood} onSelect={setMood} />}
        {step === 2 && <ActivityQuestion selected={activities} onToggle={toggleActivity} />}
        {step === 3 && <IndoorQuestion value={indoorPref} onSelect={setIndoorPref} />}
        {step === 4 && <TimeQuestion value={maxMinutes} onSelect={setMaxMinutes} />}
        <div className="taste-survey__nav">
          {step > 1 && (
            <button type="button" onClick={() => setStep(step - 1)}>
              이전
            </button>
          )}
          {step === 1 && (
            <button
              type="button"
              disabled={mood === undefined || saving}
              onClick={handleQuickStart}
            >
              빠르게 추천받기
            </button>
          )}
          {!detailed ? (
            <button
              type="button"
              onClick={startDetailed}
            >
              자세히 설정하기
            </button>
          ) : (
            <button
              type="button"
              disabled={!canContinue || saving}
              onClick={handleNext}
            >
              {step === 4 ? "추천 받기" : "다음"}
            </button>
          )}
        </div>
      </fieldset>
      {saving && <p role="status">설문 응답을 저장하고 있습니다...</p>}
      {submitError && <p role="alert">{submitError}</p>}
    </div>
  );
}

// 사용 예: <TasteSurvey onComplete={(p) => console.log(p)} />
