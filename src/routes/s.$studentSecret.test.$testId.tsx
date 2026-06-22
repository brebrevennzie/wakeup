import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { getTestForStudent, saveAttemptDraft, submitAttempt } from "@/lib/quiz.functions";
import type { AnswerValue, AnswersMap, Question } from "@/lib/quiz-types";
import { formatDuration } from "@/lib/format";

export const Route = createFileRoute("/s/$studentSecret/test/$testId")({
  head: () => ({ meta: [{ title: "Тест" }] }),
  component: TakeTest,
});

function TakeTest() {
  const { studentSecret, testId } = useParams({
    from: "/s/$studentSecret/test/$testId",
  });
  const navigate = useNavigate();
  const fetchTest = useServerFn(getTestForStudent);
  const submit = useServerFn(submitAttempt);
  const saveDraft = useServerFn(saveAttemptDraft);

  const { data, isLoading, error } = useQuery({
    queryKey: ["s-test", studentSecret, testId],
    queryFn: () => fetchTest({ data: { studentSecret, testId } }),
  });

  const [answers, setAnswers] = useState<AnswersMap>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const initedRef = useRef(false);
  const lastSentRef = useRef<string>("");
  const [elapsed, setElapsed] = useState(0);

  // Hydrate from server draft (resume after page reload / crash)
  useEffect(() => {
    if (!data || data.alreadyDone || initedRef.current) return;
    initedRef.current = true;
    if (data.draft) {
      setAnswers((data.draft.answers as AnswersMap) ?? {});
      startedAtRef.current = data.draft.startedAt ?? Date.now();
      lastSentRef.current = JSON.stringify(data.draft.answers ?? {});
    } else {
      startedAtRef.current = Date.now();
    }
  }, [data]);

  // Elapsed timer
  useEffect(() => {
    if (startedAtRef.current == null) return;
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - (startedAtRef.current ?? Date.now())) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [data]);

  // Debounced autosave of draft answers
  useEffect(() => {
    if (!data || data.alreadyDone || !initedRef.current) return;
    const payload = JSON.stringify(answers);
    if (payload === lastSentRef.current) return;
    const t = setTimeout(async () => {
      try {
        await saveDraft({
          data: {
            studentSecret,
            testId,
            answers,
            startedAt: startedAtRef.current ?? Date.now(),
          },
        });
        lastSentRef.current = payload;
        setSavedAt(Date.now());
      } catch {
        /* offline / transient — try again next change */
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [answers, data, saveDraft, studentSecret, testId]);

  // redirect to result if already submitted
  useEffect(() => {
    if (data && data.alreadyDone) {
      navigate({ to: "/result/$attemptId", params: { attemptId: data.attemptId } });
    }
  }, [data, navigate]);

  const questions = useMemo<Question[]>(
    () => (data && !data.alreadyDone ? data.questions : []),
    [data],
  );

  if (isLoading) return <Center>Загрузка…</Center>;
  if (error) return <Center error>{(error as Error).message}</Center>;
  if (!data || data.alreadyDone) return <Center>Открываем результаты…</Center>;

  const setAns = (id: string, v: AnswerValue) =>
    setAnswers((prev) => ({ ...prev, [id]: v }));

  const handleSubmit = async () => {
    setSubmitting(true);
    setSubmitErr(null);
    try {
      const res = await submit({
        data: {
          studentSecret,
          testId,
          answers,
          startedAt: startedAtRef.current ?? Date.now(),
        },
      });
      navigate({ to: "/result/$attemptId", params: { attemptId: res.attemptId } });
    } catch (e) {
      setSubmitErr(e instanceof Error ? e.message : "Ошибка");
      setSubmitting(false);
    }
  };

  const answered = questions.filter((q) => {
    const v = answers[q.id];
    if (v == null) return false;
    if (Array.isArray(v)) return v.length > 0 && v.some((x) => x !== -1);
    return String(v) !== "";
  }).length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/s/$studentSecret"
            params={{ studentSecret }}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ← Назад
          </Link>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{data.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {savedAt && (
            <span className="text-xs text-muted-foreground">
              ✓ сохранено
            </span>
          )}
          <span className="chip">⏱ {formatDuration(elapsed)}</span>
          <span className="chip-primary">
            {answered} / {questions.length}
          </span>
        </div>
      </div>

      {/* PDF намеренно скрыт от ученика — он видит только интерактивные задания */}

      <div className="space-y-4">
        {questions.map((q, idx) => (
          <QuestionInput
            key={q.id}
            idx={idx + 1}
            q={q}
            value={answers[q.id] ?? null}
            onChange={(v) => setAns(q.id, v)}
          />
        ))}
      </div>

      {submitErr && <div className="mt-4 text-sm text-destructive">{submitErr}</div>}

      <div className="sticky bottom-4 mt-8 flex justify-end">
        <button
          onClick={handleSubmit}
          disabled={submitting}
          className="btn-primary"
          style={{ minWidth: 200 }}
        >
          {submitting ? "Отправляем…" : "Отправить ответы"}
        </button>
      </div>
    </div>
  );
}

function QuestionInput({
  idx,
  q,
  value,
  onChange,
}: {
  idx: number;
  q: Question;
  value: AnswerValue;
  onChange: (v: AnswerValue) => void;
}) {
  return (
    <div className="surface p-5">
      <div className="mb-3 flex items-baseline gap-2">
        <span className="text-lg font-bold text-gradient">{q.prompt || idx}</span>
      </div>
      <InputBody q={q} value={value} onChange={onChange} />
    </div>
  );
}

function InputBody({
  q,
  value,
  onChange,
}: {
  q: Question;
  value: AnswerValue;
  onChange: (v: AnswerValue) => void;
}) {
  if (q.type === "short") {
    return (
      <input
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onChange(e.target.value)}
        className="input-field"
        placeholder="Ваш ответ"
      />
    );
  }
  if (q.type === "single") {
    return (
      <div className="space-y-2">
        {q.options.map((o, i) => (
          <label
            key={i}
            className="flex cursor-pointer items-center gap-3 rounded-md border border-border bg-input px-3 py-2 hover:border-primary/60"
          >
            <input type="radio" checked={value === i} onChange={() => onChange(i)} />
            <span>{o}</span>
          </label>
        ))}
      </div>
    );
  }
  if (q.type === "multi") {
    const arr = Array.isArray(value) ? value : [];
    return (
      <div className="space-y-2">
        {q.options.map((o, i) => (
          <label
            key={i}
            className="flex cursor-pointer items-center gap-3 rounded-md border border-border bg-input px-3 py-2 hover:border-primary/60"
          >
            <input
              type="checkbox"
              checked={arr.includes(i)}
              onChange={(e) => {
                const set = new Set(arr);
                if (e.target.checked) set.add(i);
                else set.delete(i);
                onChange([...set]);
              }}
            />
            <span>{o}</span>
          </label>
        ))}
      </div>
    );
  }
  const arr = Array.isArray(value) ? value : new Array(q.left.length).fill(-1);
  return (
    <div className="space-y-2">
      {q.left.map((l, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="rounded-md bg-input px-3 py-2 text-sm">{l}</div>
          <span className="text-muted-foreground">→</span>
          <select
            value={arr[i] ?? -1}
            onChange={(e) => {
              const next = [...arr];
              next[i] = Number(e.target.value);
              onChange(next);
            }}
            className="input-field"
          >
            <option value={-1}>—</option>
            {q.right.map((r, ri) => (
              <option key={ri} value={ri}>
                {r}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}

function Center({ children, error }: { children: React.ReactNode; error?: boolean }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className={error ? "text-destructive" : "text-muted-foreground"}>{children}</div>
    </div>
  );
}
