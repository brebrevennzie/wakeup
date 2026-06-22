import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createStudent, deleteStudent, getCabinet } from "@/lib/quiz.functions";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";

export const Route = createFileRoute("/t/$secret/")({
  component: Cabinet,
});

function Cabinet() {
  const { secret } = useParams({ from: "/t/$secret/" });
  const fetchCabinet = useServerFn(getCabinet);
  const createStud = useServerFn(createStudent);
  const delStud = useServerFn(deleteStudent);
  const qc = useQueryClient();
  const [tab, setTab] = useState<"students" | "tests">("students");
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["cabinet", secret],
    queryFn: () => fetchCabinet({ data: { secretId: secret } }),
  });

  const mut = useMutation({
    mutationFn: () => createStud({ data: { secretId: secret, name: newName } }),
    onSuccess: () => {
      setNewName("");
      setAdding(false);
      qc.invalidateQueries({ queryKey: ["cabinet", secret] });
    },
  });

  const del = useMutation({
    mutationFn: (studentId: string) =>
      delStud({ data: { secretId: secret, studentId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cabinet", secret] }),
  });

  if (isLoading) return <div className="text-muted-foreground">Загрузка…</div>;
  if (error) return <div className="text-destructive">{(error as Error).message}</div>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <TabBtn active={tab === "students"} onClick={() => setTab("students")}>
            Ученики · {data.students.length}
          </TabBtn>
          <TabBtn active={tab === "tests"} onClick={() => setTab("tests")}>
            Тесты · {data.tests.length}
          </TabBtn>
        </div>
        {tab === "students" ? (
          <button onClick={() => setAdding((v) => !v)} className="btn-primary">
            + Добавить ученика
          </button>
        ) : (
          <Link to="/t/$secret/test/new" params={{ secret }} className="btn-primary">
            + Новый тест
          </Link>
        )}
      </div>

      {tab === "students" ? (
        <>
          {adding && (
            <div className="surface p-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newName.trim()) mut.mutate();
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Имя ученика"
                  className="input-field flex-1 min-w-[220px]"
                />
                <button
                  disabled={!newName.trim() || mut.isPending}
                  className="btn-primary"
                  type="submit"
                >
                  {mut.isPending ? "Создаём…" : "Создать"}
                </button>
                <button type="button" onClick={() => setAdding(false)} className="btn-ghost">
                  Отмена
                </button>
              </form>
              {mut.error && (
                <p className="mt-2 text-sm text-destructive">{(mut.error as Error).message}</p>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.students.length === 0 && (
              <div className="surface col-span-full p-10 text-center text-muted-foreground">
                Пока нет учеников. Нажмите «Добавить ученика» наверху.
              </div>
            )}
            {data.students.map((s) => (
              <div key={s.id} className="surface hover-lift group relative p-5">
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    if (confirm(`Удалить кабинет «${s.name}» со всеми попытками?`))
                      del.mutate(s.id);
                  }}
                  className="absolute right-3 top-3 rounded-full bg-secondary/60 px-2 py-1 text-xs text-muted-foreground opacity-0 transition hover:bg-destructive/20 hover:text-destructive group-hover:opacity-100"
                  aria-label="Удалить"
                >
                  ✕
                </button>
                <Link
                  to="/t/$secret/student/$studentId"
                  params={{ secret, studentId: s.id }}
                  className="flex items-center gap-4"
                >
                  <Avatar name={s.name} src={s.avatar_url} size={52} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-lg font-semibold">{s.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {s.avg_percent !== null && (
                        <span className="chip-primary text-xs">{s.avg_percent}%</span>
                      )}
                      <span className="chip text-xs">{s.attempts_count} пройдено</span>
                      {s.pending_count > 0 && (
                        <span
                          className="chip text-xs"
                          style={{
                            color: "var(--color-accent)",
                            borderColor:
                              "color-mix(in oklch, var(--color-accent) 40%, transparent)",
                          }}
                        >
                          {s.pending_count} ждёт
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {data.tests.length === 0 && (
            <div className="surface col-span-full p-10 text-center text-muted-foreground">
              Пока нет тестов. Создайте первый!
            </div>
          )}
          {data.tests.map((t) => (
            <Link
              key={t.id}
              to="/t/$secret/test/$testId"
              params={{ secret, testId: t.id }}
              className="surface hover-lift block p-5"
            >
              <div className="font-semibold">{t.title}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="chip">{t.questions_count} заданий</span>
                <span className="chip">{t.assigned_count} назначено</span>
                <span className="chip">{t.attempts_count} сдано</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button onClick={onClick} className={active ? "btn-primary" : "btn-ghost"}>
      {children}
    </button>
  );
}
