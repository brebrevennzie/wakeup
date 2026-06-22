import { createFileRoute, Link, useNavigate, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteStudent,
  getAvatarUploadUrl,
  getStudentForTeacher,
  removeStudentAvatar,
  renameStudent,
  setStudentAssignments,
  setStudentAvatar,
} from "@/lib/quiz.functions";
import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/format";
import { Avatar } from "@/components/Avatar";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/t/$secret/student/$studentId")({
  component: StudentPage,
});

function StudentPage() {
  const { secret, studentId } = useParams({ from: "/t/$secret/student/$studentId" });
  const navigate = useNavigate();
  const fetchStudent = useServerFn(getStudentForTeacher);
  const del = useServerFn(deleteStudent);
  const assign = useServerFn(setStudentAssignments);
  const rename = useServerFn(renameStudent);
  const getAvUrl = useServerFn(getAvatarUploadUrl);
  const setAv = useServerFn(setStudentAvatar);
  const rmAv = useServerFn(removeStudentAvatar);
  const qc = useQueryClient();
  const [showAssign, setShowAssign] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [avUploading, setAvUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["student", secret, studentId],
    queryFn: () => fetchStudent({ data: { secretId: secret, studentId } }),
  });

  useEffect(() => {
    if (data) {
      setSelected(new Set(data.assignedTestIds));
      setNameDraft(data.student.name);
    }
  }, [data]);

  const saveAssign = useMutation({
    mutationFn: () =>
      assign({ data: { secretId: secret, studentId, testIds: Array.from(selected) } }),
    onSuccess: () => {
      setShowAssign(false);
      invalidate();
    },
  });

  const saveName = useMutation({
    mutationFn: () => rename({ data: { secretId: secret, studentId, name: nameDraft } }),
    onSuccess: () => {
      setEditingName(false);
      invalidate();
    },
  });

  const removeAvatar = useMutation({
    mutationFn: () => rmAv({ data: { secretId: secret, studentId } }),
    onSuccess: invalidate,
  });

  function invalidate() {
    qc.invalidateQueries({ queryKey: ["student", secret, studentId] });
    qc.invalidateQueries({ queryKey: ["cabinet", secret] });
  }

  if (isLoading) return <div className="text-muted-foreground">Загрузка…</div>;
  if (error) return <div className="text-destructive">{(error as Error).message}</div>;
  if (!data) return null;

  const studentLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/s/${data.student.secret_id}`
      : "";
  const copyLink = () => {
    navigator.clipboard.writeText(studentLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDelete = async () => {
    if (!confirm(`Удалить кабинет «${data.student.name}» со всеми попытками?`)) return;
    await del({ data: { secretId: secret, studentId } });
    qc.invalidateQueries({ queryKey: ["cabinet", secret] });
    navigate({ to: "/t/$secret", params: { secret } });
  };

  const uploadAvatar = async (file: File) => {
    setAvUploading(true);
    try {
      const { path, token } = await getAvUrl({
        data: { secretId: secret, studentId, filename: file.name },
      });
      const { error: upErr } = await supabase.storage
        .from("avatars")
        .uploadToSignedUrl(path, token, file, { contentType: file.type });
      if (upErr) throw upErr;
      await setAv({ data: { secretId: secret, studentId, avatarPath: path } });
      invalidate();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setAvUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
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

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative">
            <Avatar name={data.student.name} src={data.student.avatar_url} size={84} />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={avUploading}
              className="absolute -bottom-1 -right-1 rounded-full border border-border bg-card px-2 py-1 text-xs shadow hover:bg-secondary"
              title="Изменить аватар"
            >
              {avUploading ? "…" : "📷"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])}
            />
          </div>
          <div>
            <div className="chip">кабинет ученика</div>
            {editingName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (nameDraft.trim() && nameDraft.trim() !== data.student.name)
                    saveName.mutate();
                  else setEditingName(false);
                }}
                className="mt-2 flex gap-2"
              >
                <input
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="input-field text-2xl font-bold"
                />
                <button type="submit" className="btn-primary">
                  ✓
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(data.student.name);
                    setEditingName(false);
                  }}
                  className="btn-ghost"
                >
                  ✕
                </button>
              </form>
            ) : (
              <h1
                className="mt-2 cursor-pointer text-4xl font-bold hover:opacity-80"
                onClick={() => setEditingName(true)}
                title="Переименовать"
              >
                {data.student.name}{" "}
                <span className="text-base font-normal text-muted-foreground">✎</span>
              </h1>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.student.avatar_url && (
            <button onClick={() => removeAvatar.mutate()} className="btn-ghost">
              Убрать фото
            </button>
          )}
          <button onClick={() => setShowAssign((v) => !v)} className="btn-ghost">
            {showAssign ? "Скрыть" : "Назначить тесты"}
          </button>
          <button onClick={handleDelete} className="btn-danger">
            Удалить
          </button>
        </div>
      </div>

      <div className="surface-glow p-5">
        <div className="text-xs uppercase tracking-wide text-muted-foreground">
          Личная ссылка ученика
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <code className="flex-1 break-all rounded-md bg-input px-3 py-2 text-sm">
            {studentLink}
          </code>
          <button onClick={copyLink} className="btn-primary">
            {copied ? "Скопировано!" : "Копировать"}
          </button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Ссылка действует, пока вы не удалите кабинет.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Пройдено" value={String(data.stats.count)} />
        <Stat label="Ждёт" value={String(data.stats.pending_count)} />
        <Stat
          label="Средний"
          value={data.stats.avg_percent !== null ? `${data.stats.avg_percent}%` : "—"}
        />
        <Stat
          label="Лучший"
          value={data.stats.best_percent !== null ? `${data.stats.best_percent}%` : "—"}
        />
      </div>

      {showAssign && (
        <div className="surface p-5">
          <div className="mb-3 text-sm font-semibold">Назначить тесты этому ученику</div>
          {data.allTests.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Нет тестов в банке. Сначала создайте тест.
            </p>
          ) : (
            <>
              <div className="space-y-1">
                {data.allTests.map((t) => (
                  <label
                    key={t.id}
                    className="flex cursor-pointer items-center gap-3 rounded-md border border-border bg-input/60 px-3 py-2 hover:border-primary/50"
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(t.id)}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(t.id);
                        else next.delete(t.id);
                        setSelected(next);
                      }}
                    />
                    <span className="flex-1">{t.title}</span>
                    <span className="chip">{t.questions_count}</span>
                  </label>
                ))}
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  onClick={() => saveAssign.mutate()}
                  disabled={saveAssign.isPending}
                  className="btn-primary"
                >
                  {saveAssign.isPending ? "Сохраняем…" : "Сохранить"}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div>
        <h2 className="mb-3 text-lg font-semibold">Ждут выполнения</h2>
        {data.pending.length === 0 ? (
          <div className="surface p-5 text-center text-sm text-muted-foreground">
            Нет невыполненных тестов.
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {data.pending.map((p) => (
              <div key={p.id} className="surface p-4">
                <div className="font-medium">{p.title}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {p.questions_count} заданий
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">История попыток</h2>
        {data.attempts.length === 0 ? (
          <div className="surface p-6 text-center text-muted-foreground">
            Попыток пока нет.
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
                    <div className="font-semibold">{a.test?.title ?? "Тест удалён"}</div>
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
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-card">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-3xl font-bold">{value}</div>
    </div>
  );
}
