// Shared types and answer-checking — used on client (preview) and server (scoring).

export type QuestionType = "short" | "single" | "multi" | "match";

export type Question =
  | { id: string; type: "short"; prompt?: string; correct: string }
  | { id: string; type: "single"; prompt?: string; options: string[]; correct: number }
  | { id: string; type: "multi"; prompt?: string; options: string[]; correct: number[] }
  | {
      id: string;
      type: "match";
      prompt?: string;
      left: string[];
      right: string[];
      /** correct[i] = index in `right` that matches left[i] */
      correct: number[];
    };

export type AnswerValue = string | number | number[] | null;
export type AnswersMap = Record<string, AnswerValue>;
export type ResultsMap = Record<string, boolean>;

export function normalizeStr(v: unknown): string {
  return String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/ё/g, "е");
}

export function checkAnswer(q: Question, ans: unknown): boolean {
  if (ans == null) return false;
  switch (q.type) {
    case "short":
      return normalizeStr(ans) === normalizeStr(q.correct) && normalizeStr(ans) !== "";
    case "single":
      return Number(ans) === Number(q.correct);
    case "multi": {
      if (!Array.isArray(ans)) return false;
      const a = [...new Set(ans.map(Number))].sort((x, y) => x - y);
      const c = [...new Set((q.correct || []).map(Number))].sort((x, y) => x - y);
      return a.length === c.length && a.every((v, i) => v === c[i]);
    }
    case "match": {
      if (!Array.isArray(ans)) return false;
      const c = q.correct || [];
      if (ans.length !== c.length) return false;
      return ans.every((v, i) => Number(v) === Number(c[i]));
    }
  }
}

export function scoreAttempt(
  questions: Question[],
  answers: AnswersMap,
): { results: ResultsMap; score: number; total: number } {
  const results: ResultsMap = {};
  let score = 0;
  for (const q of questions) {
    const ok = checkAnswer(q, answers[q.id]);
    results[q.id] = ok;
    if (ok) score++;
  }
  return { results, score, total: questions.length };
}

/** Strip correct answers before exposing to student. */
export function sanitizeForStudent(questions: Question[]): Question[] {
  return questions.map((q) => {
    switch (q.type) {
      case "short":
        return { id: q.id, type: "short", prompt: q.prompt, correct: "" };
      case "single":
        return { id: q.id, type: "single", prompt: q.prompt, options: q.options, correct: -1 };
      case "multi":
        return { id: q.id, type: "multi", prompt: q.prompt, options: q.options, correct: [] };
      case "match":
        return {
          id: q.id,
          type: "match",
          prompt: q.prompt,
          left: q.left,
          right: q.right,
          correct: [],
        };
    }
  });
}
