import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { getPdfUploadUrl, deletePdf } from "@/lib/quiz.functions";

export function PdfUploader({
  secretId,
  pdfPath,
  onChange,
}: {
  secretId: string;
  pdfPath: string | null;
  onChange: (path: string | null) => void;
}) {
  const getUrl = useServerFn(getPdfUploadUrl);
  const remove = useServerFn(deletePdf);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const upload = async (file: File) => {
    setErr(null);
    setUploading(true);
    try {
      if (pdfPath) {
        await remove({ data: { secretId, path: pdfPath } }).catch(() => {});
      }
      const { path, token } = await getUrl({
        data: { secretId, filename: file.name },
      });
      const { error } = await supabase.storage
        .from("test-pdfs")
        .uploadToSignedUrl(path, token, file, { contentType: "application/pdf" });
      if (error) throw error;
      onChange(path);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setUploading(false);
    }
  };

  const removeFile = async () => {
    if (!pdfPath) return;
    setUploading(true);
    try {
      await remove({ data: { secretId, path: pdfPath } });
      onChange(null);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="surface p-4">
      {pdfPath ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm">
            <span style={{ color: "var(--color-success)" }}>●</span>
            <span className="font-medium">PDF загружен</span>
            <span className="text-muted-foreground truncate max-w-[280px]">
              {pdfPath.split("/").pop()}
            </span>
          </div>
          <div className="flex gap-2">
            <label className="btn-ghost cursor-pointer">
              Заменить
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                disabled={uploading}
                onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
              />
            </label>
            <button onClick={removeFile} className="btn-danger" disabled={uploading}>
              Удалить
            </button>
          </div>
        </div>
      ) : (
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 py-8 text-center">
          <div className="text-sm font-semibold">
            {uploading ? "Загружаем…" : "Перетащите PDF сюда или нажмите"}
          </div>
          <div className="text-xs text-muted-foreground">
            PDF с заданиями ЕГЭ — его увидит ученик
          </div>
          <input
            type="file"
            accept="application/pdf"
            className="hidden"
            disabled={uploading}
            onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
          />
        </label>
      )}
      {err && <div className="mt-2 text-sm text-destructive">{err}</div>}
    </div>
  );
}
