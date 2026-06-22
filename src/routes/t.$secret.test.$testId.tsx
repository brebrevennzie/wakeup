import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  deleteTest,
  getTestForTeacher,
  saveTest,
  setTestAssignments,
} from "@/lib/quiz.functions";

import { QuestionEditor } from "@/components/QuestionEditor";
import type { Question } from "@/lib/quiz-types";
import { formatDuration } from "@/lib/format";

export const Route = createFileRoute("/t/$secret/test/$testId")({
  component: TestDetail,
});

function TestDetail() {
  const { secret, testId } = useParams({ from: "/t/$secret/test/$testId" });
  const navigate = useNavigate();
  const fetchTest = useServerFn(getTestForTeacher);
  const save = useServerFn(saveTest);
  const del = useServerFn(deleteTest);
  const assign = useServerFn(setTestAssignments);
  const qc = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["test-teacher", secret, testId],
    queryFn: () => fetchTest({ data: { secretId: secret, testId } }),
  });

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (data) {
      setTitle(data.test.title);
      setQuestions(data.test.questions);
      setSelected(new Set(data.assignedStudentIds));
    }
  }, [data]);

  const assignMut = useMutation({
    mutationFn: () =>
      assign({
        data: { secretId: secret, testId, studentIds: Array.from(selected) },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["test-teacher", secret, testId] });
      qc.invalidateQueries({ queryKey: ["cabinet", secret] });
    },
  });

  if (isLoading) return <div className="text-muted-foreground">Загрузка…</div>;
  if (error) return <div className="text-destructive">{(error as Error).message}</div>;
  if (!data) return null;

  const handleSave = async () => {
    await save({ data: { secretId: secret, testId, title, pdfPath: null, questions } });
    setEditing(false);
    refetch();
  };

  const handleDelete = async () => {
    if (!confirm("Удалить тест и все попытки?")) return;
    await del({ data: { secretId: secret, testId } });
    qc.invalidateQueries({ queryKey: ["cabinet", secret] });
    navigate({ to: "/t/$secret", params: { secret } });
  };

  return (
    <div className="space-y-6">
      <Link
        to="/t/$secret"
        params={{ secret }}
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← К кабинету
      </Link>

      {!editing ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-3xl font-bold">{data.test.title}</h1>
            <div className="flex gap-2">
              <button onClick={() => setEditing(true)} className="btn-ghost">
                Редактировать
              </button>
              <button onClick={handleDelete} className="btn-danger">
                Удалить
              </button>
            </div>
          </div>

          <div className="surface p-5">
            <div className="mb-3 text-sm font-semibold">Назначить ученикам</div>
            {data.allStudents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Сначала добавьте учеников в кабинете.
              </p>
            ) : (
              <>
                <div className="grid gap-1 sm:grid-cols-2">
                  {data.allStudents.map((s) => (
                    <label
                      key={s.id}
                      className="flex cursor-pointer items-center gap-3 rounded-md border border-border bg-input/60 px-3 py-2 hover:border-primary/50"
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(s.id)}
                        onChange={(e) => {
                          const next = new Set(selected);
                          if (e.target.checked) next.add(s.id);
                          else next.delete(s.id);
                          setSelected(next);
                        }}
                      />
                      <span>{s.name}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-4 flex justify-end">
                  <button
                    onClick={() => assignMut.mutate()}
                    disabled={assignMut.isPending}
                    className="btn-primary"
                  >
                    {assignMut.isPending ? "Сохраняем…" : "Сохранить назначения"}
                  </button>
                </div>
              </>
            )}
          </div>

          <div>
            <h2 className="mb-3 text-lg font-semibold">
              Попытки ({data.attempts.length})
            </h2>
            {data.attempts.length === 0 ? (
              <div className="surface p-6 text-center text-muted-foreground">
                Пока никто не проходил.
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
                    <div
                      key={a.id}
                      className="surface flex flex-wrap items-center justify-between gap-3 p-4"
                    >
                      <div>
                        <div className="font-semibold">{a.student_name}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {new Date(a.created_at).toLocaleString("ru-RU")}
                          {a.duration_seconds != null && (
                            <> · {formatDuration(a.duration_seconds)}</>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="chip" style={{ color, borderColor: color }}>
                          {a.score} / {a.total} · {pct}%
                        </span>
                        <Link
                          to="/result/$attemptId"
                          params={{ attemptId: a.id }}
                          className="btn-ghost"
                        >
                          Открыть
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="input-field"
          />
          
          <QuestionEditor questions={questions} onChange={setQuestions} />
          <div className="flex justify-end gap-2">
            <button onClick={() => setEditing(false)} className="btn-ghost">
              Отмена
            </button>
            <button onClick={handleSave} className="btn-primary">
              Сохранить
            </button>
          </div>
        </>
      )}
    </div>
  );
}
