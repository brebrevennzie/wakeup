import { createServerFn } from "@tanstack/react-start";
import { scoreAttempt, sanitizeForStudent, type Question, type AnswersMap } from "./quiz-types";

const PDF_BUCKET = "test-pdfs";
const AVATAR_BUCKET = "avatars";

async function getAdmin() {
  const mod = await import("@/integrations/supabase/client.server");
  return mod.supabaseAdmin;
}

// Singleton teacher: there is exactly one owner of this whole app.
async function getOrCreateTeacher() {
  const admin = await getAdmin();
  const { data: existing } = await admin
    .from("teachers")
    .select("id, secret_id, name")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (existing) return { admin, teacher: existing };
  const { data: created, error } = await admin
    .from("teachers")
    .insert({ name: null })
    .select("id, secret_id, name")
    .single();
  if (error || !created) throw new Error(error?.message || "Не удалось инициализировать");
  return { admin, teacher: created };
}

async function requireTeacher(secretId: string) {
  // Kept for student-secret routes that still use the secret; in singleton mode
  // we accept any secret matching the only teacher row.
  const { admin, teacher } = await getOrCreateTeacher();
  if (secretId !== teacher.secret_id) {
    // backwards compat: accept any teacher row whose secret matches
    const { data } = await admin
      .from("teachers")
      .select("id, secret_id, name")
      .eq("secret_id", secretId)
      .maybeSingle();
    if (!data) throw new Error("Кабинет не найден");
    return { admin, teacher: data };
  }
  return { admin, teacher };
}

async function requireStudentBySecret(studentSecret: string) {
  const admin = await getAdmin();
  const { data, error } = await admin
    .from("students")
    .select("id, name, teacher_id, secret_id, created_at, avatar_path")
    .eq("secret_id", studentSecret)
    .maybeSingle();
  if (error || !data) throw new Error("Кабинет ученика не найден");
  return { admin, student: data as { id: string; name: string; teacher_id: string; secret_id: string; created_at: string; avatar_path: string | null } };
}

async function signPdf(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const admin = await getAdmin();
  const { data } = await admin.storage.from(PDF_BUCKET).createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
}

async function signAvatar(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const admin = await getAdmin();
  const { data } = await admin.storage.from(AVATAR_BUCKET).createSignedUrl(path, 60 * 60 * 6);
  return data?.signedUrl ?? null;
}

// ===== Bootstrap =====

export const getTeacherSecret = createServerFn({ method: "GET" }).handler(async () => {
  const { teacher } = await getOrCreateTeacher();
  return { secretId: teacher.secret_id as string };
});

// ===== Cabinet =====

export const getCabinet = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const [tRes, sRes] = await Promise.all([
      admin
        .from("tests")
        .select("id, title, created_at, questions")
        .eq("teacher_id", teacher.id)
        .order("created_at", { ascending: false }),
      admin
        .from("students")
        .select("id, name, secret_id, created_at, avatar_path")
        .eq("teacher_id", teacher.id)
        .order("created_at", { ascending: false }),
    ]);
    const studentIds = (sRes.data ?? []).map((s) => s.id as string);
    const [attRes, asgRes] = await Promise.all([
      studentIds.length
        ? admin
            .from("attempts")
            .select("id, student_id, test_id, score, total, created_at, duration_seconds, submitted_at")
            .in("student_id", studentIds)
        : Promise.resolve({ data: [] as any[] }),
      studentIds.length
        ? admin.from("assignments").select("student_id, test_id").in("student_id", studentIds)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const allAttempts = (attRes.data ?? []) as any[];
    const attempts = allAttempts.filter((a) => a.submitted_at);
    const assignments = (asgRes.data ?? []) as any[];

    const studentsWithStats = await Promise.all(
      (sRes.data ?? []).map(async (s: any) => {
        const sa = attempts.filter((a) => a.student_id === s.id);
        const totalQ = sa.reduce((sum, a) => sum + (a.total || 0), 0);
        const score = sa.reduce((sum, a) => sum + (a.score || 0), 0);
        const assignedCount = assignments.filter((a) => a.student_id === s.id).length;
        const doneTestIds = new Set(sa.map((a) => a.test_id));
        const pending = assignments.filter(
          (a) => a.student_id === s.id && !doneTestIds.has(a.test_id),
        ).length;
        return {
          id: s.id as string,
          name: s.name as string,
          secret_id: s.secret_id as string,
          avatar_url: await signAvatar(s.avatar_path),
          attempts_count: sa.length,
          assigned_count: assignedCount,
          pending_count: pending,
          avg_percent: totalQ > 0 ? Math.round((score / totalQ) * 100) : null,
        };
      }),
    );

    const testsWithCounts = (tRes.data ?? []).map((t: any) => ({
      id: t.id as string,
      title: t.title as string,
      created_at: t.created_at as string,
      questions_count: Array.isArray(t.questions) ? (t.questions as unknown[]).length : 0,
      attempts_count: attempts.filter((a) => a.test_id === t.id).length,
      assigned_count: assignments.filter((a) => a.test_id === t.id).length,
    }));

    return { tests: testsWithCounts, students: studentsWithStats };
  });

// ===== Students CRUD =====

export const createStudent = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; name: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const name = data.name.trim();
    if (!name) throw new Error("Введите имя ученика");
    const nameNorm = name.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");
    const { data: row, error } = await admin
      .from("students")
      .insert({ teacher_id: teacher.id, name, name_normalized: nameNorm })
      .select("id, secret_id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id as string, secretId: (row as any).secret_id as string };
  });

export const renameStudent = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; studentId: string; name: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const name = data.name.trim();
    if (!name) throw new Error("Имя не может быть пустым");
    const nameNorm = name.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");
    const { error } = await admin
      .from("students")
      .update({ name, name_normalized: nameNorm })
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteStudent = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; studentId: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    // collect avatar paths to remove from storage
    const { data: stu } = await admin
      .from("students")
      .select("avatar_path")
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (stu?.avatar_path) await admin.storage.from(AVATAR_BUCKET).remove([stu.avatar_path]);
    // delete attempts + assignments first (no cascade configured)
    await admin.from("attempts").delete().eq("student_id", data.studentId);
    await admin.from("assignments").delete().eq("student_id", data.studentId);
    const { error } = await admin
      .from("students")
      .delete()
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ===== Avatars =====

export const getAvatarUploadUrl = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; studentId: string; filename: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const { data: stu } = await admin
      .from("students")
      .select("id")
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (!stu) throw new Error("Ученик не найден");
    const ext = (data.filename.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${teacher.id}/${data.studentId}/${crypto.randomUUID()}.${ext}`;
    const { data: signed, error } = await admin.storage
      .from(AVATAR_BUCKET)
      .createSignedUploadUrl(path);
    if (error || !signed) throw new Error(error?.message || "Не удалось получить ссылку");
    return { path, token: signed.token, signedUrl: signed.signedUrl };
  });

export const setStudentAvatar = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; studentId: string; avatarPath: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    if (!data.avatarPath.startsWith(`${teacher.id}/${data.studentId}/`))
      throw new Error("Нет доступа");
    // remove previous avatar
    const { data: prev } = await admin
      .from("students")
      .select("avatar_path")
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (prev?.avatar_path && prev.avatar_path !== data.avatarPath) {
      await admin.storage.from(AVATAR_BUCKET).remove([prev.avatar_path]);
    }
    const { error } = await admin
      .from("students")
      .update({ avatar_path: data.avatarPath })
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id);
    if (error) throw new Error(error.message);
    return { ok: true, avatar_url: await signAvatar(data.avatarPath) };
  });

export const removeStudentAvatar = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; studentId: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const { data: prev } = await admin
      .from("students")
      .select("avatar_path")
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (prev?.avatar_path) await admin.storage.from(AVATAR_BUCKET).remove([prev.avatar_path]);
    await admin
      .from("students")
      .update({ avatar_path: null })
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id);
    return { ok: true };
  });

// ===== Student page (teacher view) =====

export const getStudentForTeacher = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; studentId: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const { data: student, error } = await admin
      .from("students")
      .select("id, name, secret_id, created_at, avatar_path")
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (error || !student) throw new Error("Ученик не найден");

    const [attRes, asgRes, testsRes] = await Promise.all([
      admin
        .from("attempts")
        .select("id, test_id, score, total, created_at, duration_seconds, submitted_at, tests(id, title)")
        .eq("student_id", student.id)
        .not("submitted_at", "is", null)
        .order("created_at", { ascending: false }),
      admin.from("assignments").select("test_id, assigned_at").eq("student_id", student.id),
      admin
        .from("tests")
        .select("id, title, questions")
        .eq("teacher_id", teacher.id)
        .order("created_at", { ascending: false }),
    ]);

    const attempts = (attRes.data ?? []).map((a: any) => ({
      id: a.id as string,
      test_id: a.test_id as string,
      score: a.score as number,
      total: a.total as number,
      created_at: a.created_at as string,
      duration_seconds: a.duration_seconds as number | null,
      test: a.tests as { id: string; title: string } | null,
    }));
    const assignments = (asgRes.data ?? []) as any[];
    const allTests = (testsRes.data ?? []).map((t: any) => ({
      id: t.id as string,
      title: t.title as string,
      questions_count: Array.isArray(t.questions) ? (t.questions as unknown[]).length : 0,
    }));
    const assignedTestIds = new Set(assignments.map((a) => a.test_id as string));
    const doneTestIds = new Set(attempts.map((a) => a.test_id));
    const pending = allTests
      .filter((t) => assignedTestIds.has(t.id) && !doneTestIds.has(t.id))
      .map((t) => ({
        ...t,
        assigned_at: (assignments.find((a) => a.test_id === t.id)?.assigned_at as string) ?? null,
      }));

    const totalQ = attempts.reduce((s, a) => s + a.total, 0);
    const totalS = attempts.reduce((s, a) => s + a.score, 0);

    return {
      student: {
        id: student.id as string,
        name: student.name as string,
        secret_id: (student as any).secret_id as string,
        created_at: student.created_at as string,
        avatar_url: await signAvatar((student as any).avatar_path),
      },
      attempts,
      pending,
      allTests,
      assignedTestIds: Array.from(assignedTestIds),
      stats: {
        count: attempts.length,
        avg_percent: totalQ > 0 ? Math.round((totalS / totalQ) * 100) : null,
        best_percent:
          attempts.length > 0
            ? Math.max(...attempts.map((a) => (a.total > 0 ? Math.round((a.score / a.total) * 100) : 0)))
            : null,
        pending_count: pending.length,
      },
    };
  });

// ===== Assignments =====

export const setStudentAssignments = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; studentId: string; testIds: string[] }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const { data: s } = await admin
      .from("students")
      .select("id")
      .eq("id", data.studentId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (!s) throw new Error("Ученик не найден");
    const { data: ts } = await admin
      .from("tests")
      .select("id")
      .eq("teacher_id", teacher.id)
      .in("id", data.testIds.length ? data.testIds : ["00000000-0000-0000-0000-000000000000"]);
    const validIds = new Set((ts ?? []).map((t: any) => t.id as string));
    const rows = data.testIds
      .filter((id) => validIds.has(id))
      .map((test_id) => ({ student_id: data.studentId, test_id }));
    await admin.from("assignments").delete().eq("student_id", data.studentId);
    if (rows.length) {
      const { error } = await admin.from("assignments").insert(rows);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const setTestAssignments = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; testId: string; studentIds: string[] }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const { data: t } = await admin
      .from("tests")
      .select("id")
      .eq("id", data.testId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (!t) throw new Error("Тест не найден");
    const { data: ss } = await admin
      .from("students")
      .select("id")
      .eq("teacher_id", teacher.id)
      .in("id", data.studentIds.length ? data.studentIds : ["00000000-0000-0000-0000-000000000000"]);
    const validIds = new Set((ss ?? []).map((s: any) => s.id as string));
    const rows = data.studentIds
      .filter((id) => validIds.has(id))
      .map((student_id) => ({ student_id, test_id: data.testId }));
    await admin.from("assignments").delete().eq("test_id", data.testId);
    if (rows.length) {
      const { error } = await admin.from("assignments").insert(rows);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

// ===== PDF =====

export const getPdfUploadUrl = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; filename: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const safeName = data.filename.replace(/[^a-zA-Zа-яА-Я0-9._-]/g, "_");
    const path = `${teacher.id}/${crypto.randomUUID()}-${safeName}`;
    const { data: signed, error } = await admin.storage
      .from(PDF_BUCKET)
      .createSignedUploadUrl(path);
    if (error || !signed) throw new Error(error?.message || "Не удалось получить ссылку");
    return { path, token: signed.token, signedUrl: signed.signedUrl };
  });

export const deletePdf = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; path: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    if (!data.path.startsWith(`${teacher.id}/`)) throw new Error("Нет доступа");
    await admin.storage.from(PDF_BUCKET).remove([data.path]);
    return { ok: true };
  });

// ===== Tests =====

export const saveTest = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      secretId: string;
      testId?: string;
      title: string;
      pdfPath: string | null;
      questions: Question[];
    }) => d,
  )
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    if (data.testId) {
      const { error } = await admin
        .from("tests")
        .update({
          title: data.title,
          pdf_path: data.pdfPath,
          questions: data.questions as unknown as never,
        })
        .eq("id", data.testId)
        .eq("teacher_id", teacher.id);
      if (error) throw new Error(error.message);
      return { id: data.testId };
    }
    const { data: row, error } = await admin
      .from("tests")
      .insert({
        teacher_id: teacher.id,
        title: data.title,
        pdf_path: data.pdfPath,
        questions: data.questions as unknown as never,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id as string };
  });

export const getTestForTeacher = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; testId: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const { data: test, error } = await admin
      .from("tests")
      .select("id, title, pdf_path, questions, created_at")
      .eq("id", data.testId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (error || !test) throw new Error("Тест не найден");
    const [attRes, asgRes, sRes] = await Promise.all([
      admin
        .from("attempts")
        .select("id, student_id, score, total, created_at, duration_seconds, submitted_at, students(name)")
        .eq("test_id", test.id)
        .not("submitted_at", "is", null)
        .order("created_at", { ascending: false }),
      admin.from("assignments").select("student_id").eq("test_id", test.id),
      admin
        .from("students")
        .select("id, name")
        .eq("teacher_id", teacher.id)
        .order("name"),
    ]);
    return {
      test: {
        ...test,
        pdf_url: await signPdf(test.pdf_path),
        questions: test.questions as unknown as Question[],
      },
      attempts: (attRes.data ?? []).map((a: any) => ({
        id: a.id as string,
        student_id: a.student_id as string,
        score: a.score as number,
        total: a.total as number,
        created_at: a.created_at as string,
        duration_seconds: a.duration_seconds as number | null,
        student_name: (a.students as { name: string } | null)?.name ?? "—",
      })),
      assignedStudentIds: (asgRes.data ?? []).map((a: any) => a.student_id as string),
      allStudents: (sRes.data ?? []).map((s: any) => ({ id: s.id as string, name: s.name as string })),
    };
  });

export const deleteTest = createServerFn({ method: "POST" })
  .inputValidator((d: { secretId: string; testId: string }) => d)
  .handler(async ({ data }) => {
    const { admin, teacher } = await requireTeacher(data.secretId);
    const { data: t } = await admin
      .from("tests")
      .select("pdf_path")
      .eq("id", data.testId)
      .eq("teacher_id", teacher.id)
      .maybeSingle();
    if (t?.pdf_path) await admin.storage.from(PDF_BUCKET).remove([t.pdf_path]);
    await admin.from("attempts").delete().eq("test_id", data.testId);
    await admin.from("assignments").delete().eq("test_id", data.testId);
    const { error } = await admin
      .from("tests")
      .delete()
      .eq("id", data.testId)
      .eq("teacher_id", teacher.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ===== Student-facing =====

export const getStudentCabinet = createServerFn({ method: "POST" })
  .inputValidator((d: { studentSecret: string }) => d)
  .handler(async ({ data }) => {
    const { admin, student } = await requireStudentBySecret(data.studentSecret);
    const [asgRes, attRes, testsRes] = await Promise.all([
      admin.from("assignments").select("test_id, assigned_at").eq("student_id", student.id),
      admin
        .from("attempts")
        .select("id, test_id, score, total, created_at, duration_seconds, submitted_at, tests(id, title)")
        .eq("student_id", student.id)
        .not("submitted_at", "is", null)
        .order("created_at", { ascending: false }),
      admin
        .from("tests")
        .select("id, title, questions")
        .eq("teacher_id", student.teacher_id),
    ]);
    const tests = (testsRes.data ?? []).map((t: any) => ({
      id: t.id as string,
      title: t.title as string,
      questions_count: Array.isArray(t.questions) ? (t.questions as unknown[]).length : 0,
    }));
    const assignments = (asgRes.data ?? []) as any[];
    const attempts = (attRes.data ?? []).map((a: any) => ({
      id: a.id as string,
      test_id: a.test_id as string,
      score: a.score as number,
      total: a.total as number,
      created_at: a.created_at as string,
      duration_seconds: a.duration_seconds as number | null,
      test: a.tests as { id: string; title: string } | null,
    }));
    const doneTestIds = new Set(attempts.map((a) => a.test_id));
    const pending = tests
      .filter((t) => assignments.some((a) => a.test_id === t.id) && !doneTestIds.has(t.id))
      .map((t) => ({
        ...t,
        assigned_at: (assignments.find((a) => a.test_id === t.id)?.assigned_at as string) ?? null,
      }));

    const totalQ = attempts.reduce((s, a) => s + a.total, 0);
    const totalS = attempts.reduce((s, a) => s + a.score, 0);
    return {
      student: {
        name: student.name,
        secret_id: student.secret_id,
        avatar_url: await signAvatar(student.avatar_path),
      },
      pending,
      attempts,
      stats: {
        count: attempts.length,
        pending_count: pending.length,
        avg_percent: totalQ > 0 ? Math.round((totalS / totalQ) * 100) : null,
        best_percent:
          attempts.length > 0
            ? Math.max(...attempts.map((a) => (a.total > 0 ? Math.round((a.score / a.total) * 100) : 0)))
            : null,
      },
    };
  });

export const getTestForStudent = createServerFn({ method: "POST" })
  .inputValidator((d: { studentSecret: string; testId: string }) => d)
  .handler(async ({ data }) => {
    const { admin, student } = await requireStudentBySecret(data.studentSecret);
    const { data: asg } = await admin
      .from("assignments")
      .select("test_id")
      .eq("student_id", student.id)
      .eq("test_id", data.testId)
      .maybeSingle();
    if (!asg) throw new Error("Этот тест вам не назначен");
    const { data: existing } = await admin
      .from("attempts")
      .select("id, answers, started_at, submitted_at")
      .eq("student_id", student.id)
      .eq("test_id", data.testId)
      .maybeSingle();
    if (existing && existing.submitted_at) {
      return { alreadyDone: true as const, attemptId: existing.id as string };
    }
    const { data: test, error } = await admin
      .from("tests")
      .select("id, title, pdf_path, questions, teacher_id")
      .eq("id", data.testId)
      .maybeSingle();
    if (error || !test) throw new Error("Тест не найден");
    if (test.teacher_id !== student.teacher_id) throw new Error("Нет доступа");
    return {
      alreadyDone: false as const,
      id: test.id as string,
      title: test.title as string,
      // PDF ученику не отдаём — только интерактивные задания
      questions: sanitizeForStudent(test.questions as unknown as Question[]),
      draft: existing
        ? {
            answers: (existing.answers ?? {}) as AnswersMap,
            startedAt: existing.started_at
              ? new Date(existing.started_at as string).getTime()
              : null,
          }
        : null,
    };
  });

// Save partial answers; idempotent upsert with submitted_at=null.
export const saveAttemptDraft = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { studentSecret: string; testId: string; answers: AnswersMap; startedAt: number }) => d,
  )
  .handler(async ({ data }) => {
    const { admin, student } = await requireStudentBySecret(data.studentSecret);
    const { data: asg } = await admin
      .from("assignments")
      .select("test_id")
      .eq("student_id", student.id)
      .eq("test_id", data.testId)
      .maybeSingle();
    if (!asg) throw new Error("Тест не назначен");

    const { data: existing } = await admin
      .from("attempts")
      .select("id, submitted_at, started_at")
      .eq("student_id", student.id)
      .eq("test_id", data.testId)
      .maybeSingle();

    // Don't overwrite a submitted attempt
    if (existing?.submitted_at) return { ok: true, submitted: true };

    const startedAtIso = existing?.started_at
      ? existing.started_at
      : new Date(Math.max(0, Math.min(Date.now(), data.startedAt))).toISOString();

    if (existing) {
      await admin
        .from("attempts")
        .update({ answers: data.answers as unknown as never })
        .eq("id", existing.id);
    } else {
      await admin.from("attempts").insert({
        student_id: student.id,
        test_id: data.testId,
        answers: data.answers as unknown as never,
        results: {} as unknown as never,
        score: 0,
        total: 0,
        started_at: startedAtIso,
        submitted_at: null,
      });
    }
    return { ok: true, submitted: false };
  });

export const submitAttempt = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { studentSecret: string; testId: string; answers: AnswersMap; startedAt: number }) => d,
  )
  .handler(async ({ data }) => {
    const { admin, student } = await requireStudentBySecret(data.studentSecret);
    const { data: asg } = await admin
      .from("assignments")
      .select("test_id")
      .eq("student_id", student.id)
      .eq("test_id", data.testId)
      .maybeSingle();
    if (!asg) throw new Error("Тест не назначен");

    const { data: existing } = await admin
      .from("attempts")
      .select("id, started_at, submitted_at")
      .eq("student_id", student.id)
      .eq("test_id", data.testId)
      .maybeSingle();

    if (existing?.submitted_at) return { attemptId: existing.id as string };

    const { data: test, error } = await admin
      .from("tests")
      .select("id, teacher_id, questions")
      .eq("id", data.testId)
      .maybeSingle();
    if (error || !test) throw new Error("Тест не найден");
    if (test.teacher_id !== student.teacher_id) throw new Error("Нет доступа");

    const questions = test.questions as unknown as Question[];
    const { results, score, total } = scoreAttempt(questions, data.answers);

    const startedAtIso = existing?.started_at
      ? (existing.started_at as string)
      : new Date(Math.max(0, Math.min(Date.now(), data.startedAt))).toISOString();
    const duration = Math.max(
      0,
      Math.round((Date.now() - new Date(startedAtIso).getTime()) / 1000),
    );
    const nowIso = new Date().toISOString();

    if (existing) {
      const { error: upErr } = await admin
        .from("attempts")
        .update({
          answers: data.answers as unknown as never,
          results: results as unknown as never,
          score,
          total,
          duration_seconds: duration,
          submitted_at: nowIso,
        })
        .eq("id", existing.id);
      if (upErr) throw new Error(upErr.message);
      return { attemptId: existing.id as string };
    }

    const { data: att, error: attErr } = await admin
      .from("attempts")
      .insert({
        test_id: test.id,
        student_id: student.id,
        answers: data.answers as unknown as never,
        results: results as unknown as never,
        score,
        total,
        started_at: startedAtIso,
        submitted_at: nowIso,
        duration_seconds: duration,
      })
      .select("id")
      .single();
    if (attErr) throw new Error(attErr.message);
    return { attemptId: att.id as string };
  });

export const getAttemptResult = createServerFn({ method: "POST" })
  .inputValidator((d: { attemptId: string }) => d)
  .handler(async ({ data }) => {
    const admin = await getAdmin();
    const { data: a, error } = await admin
      .from("attempts")
      .select(
        "id, answers, results, score, total, created_at, duration_seconds, started_at, submitted_at, students(name, secret_id), tests(id, title, pdf_path, questions)",
      )
      .eq("id", data.attemptId)
      .maybeSingle();
    if (error || !a) throw new Error("Результат не найден");
    const test = a.tests as { id: string; title: string; pdf_path: string | null; questions: unknown } | null;
    if (!test) throw new Error("Тест не найден");
    const stu = a.students as { name: string; secret_id?: string } | null;
    return {
      id: a.id,
      score: a.score,
      total: a.total,
      created_at: a.created_at,
      duration_seconds: (a as any).duration_seconds as number | null,
      student_name: stu?.name ?? "",
      student_secret: (stu as any)?.secret_id as string | undefined,
      answers: a.answers as unknown as AnswersMap,
      results: a.results as unknown as Record<string, boolean>,
      test: {
        id: test.id,
        title: test.title,
        pdf_url: await signPdf(test.pdf_path),
        questions: test.questions as unknown as Question[],
      },
    };
  });
