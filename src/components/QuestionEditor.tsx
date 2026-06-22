import { useState } from "react";
import type { Question } from "@/lib/quiz-types";

let counter = 0;
const newId = () => {
  counter++;
  return `q_${Date.now()}_${counter}`;
};

export function QuestionEditor({
  questions,
  onChange,
}: {
  questions: Question[];
  onChange: (q: Question[]) => void;
}) {
  const update = (idx: number, patch: Partial<Question>) => {
    const next = [...questions];
    next[idx] = { ...next[idx], ...patch } as Question;
    onChange(next);
  };
  const remove = (idx: number) => onChange(questions.filter((_, i) => i !== idx));
  const add = (type: Question["type"]) => {
    const base = { id: newId(), prompt: "" };
    const q: Question =
      type === "short"
        ? { ...base, type: "short", correct: "" }
        : type === "single"
          ? { ...base, type: "single", options: ["", ""], correct: 0 }
          : type === "multi"
            ? { ...base, type: "multi", options: ["", ""], correct: [] }
            : { ...base, type: "match", left: ["", ""], right: ["", ""], correct: [0, 1] };
    onChange([...questions, q]);
  };

  return (
    <div className="space-y-3">
      {questions.map((q, i) => (
        <div key={q.id} className="surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-semibold text-muted-foreground">
              Задание {i + 1} ·{" "}
              <span style={{ color: "var(--color-primary)" }}>{typeLabel(q.type)}</span>
            </div>
            <button onClick={() => remove(i)} className="btn-danger text-xs">
              Удалить
            </button>
          </div>
          <input
            value={q.prompt ?? ""}
            onChange={(e) => update(i, { prompt: e.target.value } as Partial<Question>)}
            placeholder={`Номер или подпись (например: ${i + 1})`}
            className="input-field mb-3"
          />
          <QuestionFields q={q} onUpdate={(p) => update(i, p)} />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button onClick={() => add("short")} className="btn-ghost">
          + Короткий ответ
        </button>
        <button onClick={() => add("single")} className="btn-ghost">
          + Один вариант
        </button>
        <button onClick={() => add("multi")} className="btn-ghost">
          + Несколько вариантов
        </button>
        <button onClick={() => add("match")} className="btn-ghost">
          + Соответствие
        </button>
      </div>
    </div>
  );
}

function typeLabel(t: Question["type"]) {
  return t === "short"
    ? "короткий ответ"
    : t === "single"
      ? "один вариант"
      : t === "multi"
        ? "несколько вариантов"
        : "соответствие";
}

function QuestionFields({
  q,
  onUpdate,
}: {
  q: Question;
  onUpdate: (p: Partial<Question>) => void;
}) {
  if (q.type === "short") {
    return (
      <div>
        <label className="mb-1 block text-xs text-muted-foreground">
          Правильный ответ (регистр не важен)
        </label>
        <input
          value={q.correct}
          onChange={(e) => onUpdate({ correct: e.target.value } as Partial<Question>)}
          className="input-field"
          placeholder="например: 1234 или синоним"
        />
      </div>
    );
  }
  if (q.type === "single" || q.type === "multi") {
    return (
      <OptionsEditor
        options={q.options}
        correctAsArray={q.type === "single" ? [q.correct] : q.correct}
        single={q.type === "single"}
        onOptionsChange={(options) => onUpdate({ options } as Partial<Question>)}
        onCorrectChange={(arr) =>
          onUpdate(
            (q.type === "single"
              ? { correct: arr[0] ?? 0 }
              : { correct: arr }) as Partial<Question>,
          )
        }
      />
    );
  }
  return <MatchEditor q={q} onUpdate={onUpdate} />;
}

function OptionsEditor({
  options,
  correctAsArray,
  single,
  onOptionsChange,
  onCorrectChange,
}: {
  options: string[];
  correctAsArray: number[];
  single: boolean;
  onOptionsChange: (o: string[]) => void;
  onCorrectChange: (c: number[]) => void;
}) {
  return (
    <div className="space-y-2">
      {options.map((opt, i) => (
        <div key={i} className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type={single ? "radio" : "checkbox"}
              checked={correctAsArray.includes(i)}
              onChange={(e) => {
                if (single) onCorrectChange([i]);
                else {
                  const set = new Set(correctAsArray);
                  if (e.target.checked) set.add(i);
                  else set.delete(i);
                  onCorrectChange([...set]);
                }
              }}
            />
            верно
          </label>
          <input
            value={opt}
            onChange={(e) => {
              const next = [...options];
              next[i] = e.target.value;
              onOptionsChange(next);
            }}
            className="input-field flex-1"
            placeholder={`Вариант ${i + 1}`}
          />
          <button
            onClick={() => {
              onOptionsChange(options.filter((_, j) => j !== i));
              onCorrectChange(correctAsArray.filter((c) => c !== i).map((c) => (c > i ? c - 1 : c)));
            }}
            className="btn-danger text-xs"
          >
            ×
          </button>
        </div>
      ))}
      <button
        onClick={() => onOptionsChange([...options, ""])}
        className="btn-ghost text-xs"
      >
        + Вариант
      </button>
    </div>
  );
}

function MatchEditor({
  q,
  onUpdate,
}: {
  q: Extract<Question, { type: "match" }>;
  onUpdate: (p: Partial<Question>) => void;
}) {
  const setLeft = (i: number, v: string) => {
    const left = [...q.left];
    left[i] = v;
    onUpdate({ left } as Partial<Question>);
  };
  const setRight = (i: number, v: string) => {
    const right = [...q.right];
    right[i] = v;
    onUpdate({ right } as Partial<Question>);
  };
  const setCorrect = (i: number, ri: number) => {
    const correct = [...q.correct];
    correct[i] = ri;
    onUpdate({ correct } as Partial<Question>);
  };
  return (
    <div className="space-y-2">
      <div className="text-xs text-muted-foreground">
        Для каждой строки слева выберите правильную строку справа.
      </div>
      <div className="space-y-2">
        {q.left.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
            <input
              value={l}
              onChange={(e) => setLeft(i, e.target.value)}
              placeholder={`Слева ${i + 1}`}
              className="input-field"
            />
            <span className="text-muted-foreground">→</span>
            <select
              value={q.correct[i] ?? 0}
              onChange={(e) => setCorrect(i, Number(e.target.value))}
              className="input-field"
            >
              {q.right.map((r, ri) => (
                <option key={ri} value={ri}>
                  {r || `Справа ${ri + 1}`}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                onUpdate({
                  left: q.left.filter((_, j) => j !== i),
                  correct: q.correct.filter((_, j) => j !== i),
                } as Partial<Question>);
              }}
              className="btn-danger text-xs"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <button
        onClick={() =>
          onUpdate({
            left: [...q.left, ""],
            correct: [...q.correct, 0],
          } as Partial<Question>)
        }
        className="btn-ghost text-xs"
      >
        + Строка слева
      </button>
      <div className="mt-3 border-t border-border/60 pt-3 text-xs text-muted-foreground">
        Варианты справа:
      </div>
      {q.right.map((r, ri) => (
        <div key={ri} className="flex gap-2">
          <input
            value={r}
            onChange={(e) => setRight(ri, e.target.value)}
            placeholder={`Справа ${ri + 1}`}
            className="input-field"
          />
          <button
            onClick={() => {
              onUpdate({
                right: q.right.filter((_, j) => j !== ri),
                correct: q.correct.map((c) => (c > ri ? c - 1 : c === ri ? 0 : c)),
              } as Partial<Question>);
            }}
            className="btn-danger text-xs"
          >
            ×
          </button>
        </div>
      ))}
      <button
        onClick={() => onUpdate({ right: [...q.right, ""] } as Partial<Question>)}
        className="btn-ghost text-xs"
      >
        + Вариант справа
      </button>
    </div>
  );
}
