
-- Singleton teacher: clean spare rows
DELETE FROM public.teachers WHERE id NOT IN (SELECT id FROM public.teachers ORDER BY created_at ASC LIMIT 1);

-- Avatars on students
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS avatar_path text;

-- Drafts: in-progress attempts
ALTER TABLE public.attempts ADD COLUMN IF NOT EXISTS submitted_at timestamptz;
UPDATE public.attempts SET submitted_at = created_at WHERE submitted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS attempts_student_test_unique
  ON public.attempts(student_id, test_id);
