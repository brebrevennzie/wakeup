import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getStudentCabinet } from "@/lib/quiz.functions";
import { formatDuration } from "@/lib/format";

export const Route = createFileRoute("/s/$studentSecret/")({
  head: () => ({ meta: [{ title: "Мой кабинет" }] }),
  component: StudentCabinet,
});

function StudentCabinet() {
  const { studentSecret } = useParams({ from: "/s/$studentSecret/" });
  const fetch = useServerFn(getStudentCabinet);
  const { data, isLoading, error } = useQuery({
    queryKey: ["s-cabinet", studentSecret],
    queryFn: () => fetch({ data: { studentSecret } }),
  });

  if (isLoading) return <Center>Загрузка…</Center>;
  if (error) return <Center error>{(error as Error).message}</Center>;
  if (!data) return null;

  return (
    <div className="mx-auto max-w-4xl px-5 py-10">
      <div className="surface-glow p-6 sm:p-8">
        <span className="chip-primary">мой кабинет</span>
        <h1 className="mt-3 text-3xl font-bold sm:text-4xl">
          Привет, <span className="text-gradient">{data.student.name}</span>
        </h1>
        <div className="mt-6 grid gap-3 sm:grid-cols-4">
          <Stat label="Ждут" value={String(data.stats.pending_count)} />
          <Stat label="Пройдено" value={String(data.stats.count)} />
          <Stat
            label="Средний"
            value={data.stats.avg_percent !== null ? `${data.stats.avg_percent}%` : "—"}
          />
          <Stat
            label="Лучший"
            value={data.stats.best_percent !== null ? `${data.stats.best_percent}%` : "—"}
          />
        </div>
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Нужно выполнить</h2>
        {data.pending.length === 0 ? (
          <div className="surface p-6 text-center text-sm text-muted-foreground">
            Сейчас нет новых тестов. Загляни позже!
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {data.pending.map((p) => (
              <Link
                key={p.id}
                to="/s/$studentSecret/test/$testId"
                params={{ studentSecret, testId: p.id }}
                className="surface hover-lift block p-5"
              >
                <div className="font-semibold">{p.title}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="chip">{p.questions_count} заданий</span>
                  <span className="ml-auto text-sm font-medium text-primary">Начать →</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-semibold">Пройденные</h2>
        {data.attempts.length === 0 ? (
          <div className="surface p-6 text-center text-sm text-muted-foreground">
            Здесь появятся результаты после первого теста.
          </div>
        ) : (
          <div className="space-y-2">
            {data.attempts.map((a) => {
              const pct = a.total > 0 ? Math.round((a.score / a.total) * 100) : 0;
              const color =
                pct >= 80
                  ? "var(--color-success)"
                  : pct >= 50
                    ? "var(--color-primary)"
                    : "var(--color-destructive)";
              return (
                <Link
                  key={a.id}
                  to="/result/$attemptId"
                  params={{ attemptId: a.id }}
                  className="surface hover-lift flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div>
                    <div className="font-semibold">{a.test?.title ?? "Тест"}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {new Date(a.created_at).toLocaleString("ru-RU")}
                      {a.duration_seconds != null && <> · {formatDuration(a.duration_seconds)}</>}
                    </div>
                  </div>
                  <span className="chip" style={{ color, borderColor: color }}>
                    {a.score} / {a.total} · {pct}%
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-card">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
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
