import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getAttemptResult } from "@/lib/quiz.functions";
import type { Question } from "@/lib/quiz-types";
import { formatDuration } from "@/lib/format";

export const Route = createFileRoute("/result/$attemptId")({
  head: () => ({ meta: [{ title: "Результаты теста" }] }),
  component: ResultPage,
});

function ResultPage() {
  const { attemptId } = useParams({ from: "/result/$attemptId" });
  const fetch = useServerFn(getAttemptResult);
  const { data, isLoading, error } = useQuery({
    queryKey: ["result", attemptId],
    queryFn: () => fetch({ data: { attemptId } }),
  });

  if (isLoading) return <div className="p-6 text-muted-foreground">Загрузка…</div>;
  if (error) return <div className="p-6 text-destructive">{(error as Error).message}</div>;
  if (!data) return null;

  const pct = data.total > 0 ? Math.round((data.score / data.total) * 100) : 0;
  const color =
    pct >= 80
      ? "var(--color-success)"
      : pct >= 50
        ? "var(--color-primary)"
        : "var(--color-destructive)";

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {data.student_secret && (
        <Link
          to="/s/$studentSecret"
          params={{ studentSecret: data.student_secret }}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← В мой кабинет
        </Link>
      )}
      <div className="surface-glow mt-3 mb-6 p-6 sm:p-8">
        <div className="chip">{data.student_name}</div>
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{data.test.title}</h1>
        <div className="mt-5 flex flex-wrap items-baseline gap-4">
          <div className="text-6xl font-bold" style={{ color }}>
            {data.score}
            <span className="text-3xl text-muted-foreground"> / {data.total}</span>
          </div>
          <div className="text-3xl font-semibold" style={{ color }}>
            {pct}%
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span className="chip">
            {new Date(data.created_at).toLocaleString("ru-RU")}
          </span>
          {data.duration_seconds != null && (
            <span className="chip">⏱ {formatDuration(data.duration_seconds)}</span>
          )}
        </div>
      </div>

      {data.test.pdf_url && (
        <details className="surface mb-6 p-4">
          <summary className="cursor-pointer font-semibold">Показать PDF с заданиями</summary>
          <iframe
            src={data.test.pdf_url}
            title="Задания"
            className="mt-3 h-[70vh] w-full"
            style={{ background: "white" }}
          />
        </details>
      )}

      <h2 className="mb-3 text-lg font-semibold">Разбор ответов</h2>
      <div className="space-y-3">
        {data.test.questions.map((q, idx) => {
          const ok = data.results[q.id];
          return (
            <div
              key={q.id}
              className="surface p-5"
              style={{
                borderColor: ok ? "var(--color-success)" : "var(--color-destructive)",
                background: ok
                  ? "color-mix(in oklch, var(--color-success) 10%, var(--color-card))"
                  : "color-mix(in oklch, var(--color-destructive) 10%, var(--color-card))",
              }}
            >
              <div className="mb-2 flex items-center gap-2">
                <span className="text-lg font-bold">
                  {q.prompt || `Задание ${idx + 1}`}
                </span>
                <span
                  className="chip"
                  style={{
                    color: ok ? "var(--color-success)" : "var(--color-destructive)",
                    background: "transparent",
                    border: `1px solid currentColor`,
                  }}
                >
                  {ok ? "✓ верно" : "✗ ошибка"}
                </span>
              </div>
              <AnswerReview q={q} given={data.answers[q.id]} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AnswerReview({ q, given }: { q: Question; given: unknown }) {
  const fmt = (v: unknown): string => {
    if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) return "— нет ответа";
    if (q.type === "single") return q.options[Number(v)] ?? String(v);
    if (q.type === "multi" && Array.isArray(v))
      return v.map((i) => q.options[Number(i)] ?? i).join(", ");
    if (q.type === "match" && Array.isArray(v))
      return q.left.map((l, i) => `${l} → ${q.right[Number(v[i])] ?? "—"}`).join("; ");
    return String(v);
  };
  const correct = (): string => {
    if (q.type === "short") return q.correct;
    if (q.type === "single") return q.options[q.correct] ?? String(q.correct);
    if (q.type === "multi") return q.correct.map((i) => q.options[i]).join(", ");
    if (q.type === "match")
      return q.left.map((l, i) => `${l} → ${q.right[q.correct[i]] ?? "—"}`).join("; ");
    return "";
  };
  return (
    <div className="space-y-1 text-sm">
      <div>
        <span className="text-muted-foreground">Ответ ученика: </span>
        <span className="font-medium">{fmt(given)}</span>
      </div>
      <div>
        <span className="text-muted-foreground">Правильный: </span>
        <span className="font-medium" style={{ color: "var(--color-success)" }}>
          {correct()}
        </span>
      </div>
    </div>
  );
}
