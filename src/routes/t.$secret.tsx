import { createFileRoute, Link, Outlet, useParams } from "@tanstack/react-router";

export const Route = createFileRoute("/t/$secret")({
  component: TeacherLayout,
});

function TeacherLayout() {
  const { secret } = useParams({ from: "/t/$secret" });
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-border/60 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link
            to="/t/$secret"
            params={{ secret }}
            className="flex items-center gap-2 text-lg font-bold tracking-tight"
          >
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: "var(--gradient-primary)", boxShadow: "var(--shadow-glow)" }}
            />
            Кабинет преподавателя
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">
        <Outlet />
      </main>
    </div>
  );
}
