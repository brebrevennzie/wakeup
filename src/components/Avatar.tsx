export function Avatar({
  name,
  src,
  size = 44,
}: {
  name: string;
  src?: string | null;
  size?: number;
}) {
  const initial = (name?.trim()?.[0] || "?").toUpperCase();
  const hue = hashHue(name || "?");
  return (
    <div
      className="relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-semibold text-white shadow-sm ring-1 ring-border/60"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        background: src
          ? "transparent"
          : `linear-gradient(135deg, oklch(0.65 0.16 ${hue}), oklch(0.55 0.18 ${(hue + 60) % 360}))`,
      }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="h-full w-full object-cover" />
      ) : (
        initial
      )}
    </div>
  );
}

function hashHue(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 360;
}
