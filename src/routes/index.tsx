import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { getTeacherSecret } from "@/lib/quiz.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Кабинет преподавателя" },
      {
        name: "description",
        content:
          "Интерактивные тесты ЕГЭ из PDF: ученики, статистика, автосохранение прогресса.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  const fetchSecret = useServerFn(getTeacherSecret);
  const navigate = useNavigate();
  const { data, error } = useQuery({
    queryKey: ["teacher-secret"],
    queryFn: () => fetchSecret(),
    staleTime: Infinity,
  });

  useEffect(() => {
    if (data?.secretId) {
      navigate({
        to: "/t/$secret",
        params: { secret: data.secretId },
        replace: true,
      });
    }
  }, [data, navigate]);

  return (
    <div className="flex min-h-screen items-center justify-center px-6 text-muted-foreground">
      {error ? (
        <span className="text-destructive">{(error as Error).message}</span>
      ) : (
        "Открываем кабинет…"
      )}
    </div>
  );
}
