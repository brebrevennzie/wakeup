import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { saveTest } from "@/lib/quiz.functions";
import { QuestionEditor } from "@/components/QuestionEditor";
import type { Question } from "@/lib/quiz-types";

export const Route = createFileRoute("/t/$secret/test/new")({
  component: NewTest,
});

function NewTest() {
  const { secret } = useParams({ from: "/t/$secret/test/new" });
  const navigate = useNavigate();
  const save = useServerFn(saveTest);
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSave = async () => {
    setErr(null);
    if (!title.trim()) return setErr("Введите название теста");
    if (questions.length === 0) return setErr("Добавьте хотя бы одно задание");
    setSaving(true);
    try {
      const res = await save({
        data: { secretId: secret, title: title.trim(), pdfPath: null, questions },
      });
      navigate({ to: "/t/$secret/test/$testId", params: { secret, testId: res.id } });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Ошибка");
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Новый тест</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Добавьте задания: впишите текст вопроса, варианты ответов или правильный ответ
          словом. Ученик увидит только сами задания.
        </p>
      </div>

      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Название теста (например, ЕГЭ англ. — Вариант 3)"
        className="input-field"
      />

      <div>
        <h2 className="mb-3 text-lg font-semibold">Задания</h2>
        <QuestionEditor questions={questions} onChange={setQuestions} />
      </div>

      {err && <div className="text-sm text-destructive">{err}</div>}

      <div className="flex justify-end gap-2 pt-4">
        <button
          onClick={() => navigate({ to: "/t/$secret", params: { secret } })}
          className="btn-ghost"
        >
          Отмена
        </button>
        <button onClick={handleSave} disabled={saving} className="btn-primary">
          {saving ? "Сохраняем…" : "Сохранить тест"}
        </button>
      </div>
    </div>
  );
}
