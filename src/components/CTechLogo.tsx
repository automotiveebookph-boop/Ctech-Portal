export function CTechLogo({
  variant = "light",
  size = "md",
}: {
  variant?: "light" | "dark";
  size?: "sm" | "md";
}) {
  const shield = size === "sm" ? "h-9" : "h-12";
  const shieldPx = size === "sm" ? 36 : 48;
  const shieldW = size === "sm" ? 34 : 46;
  const wordmark = size === "sm" ? "text-base" : "text-xl";
  const sub = size === "sm" ? "text-[9px]" : "text-[10px]";
  const wordColor = variant === "light" ? "text-white" : "text-[#0F1E3A]";
  const subColor = variant === "light" ? "text-white/60" : "text-stone-500";

  return (
    <div className="flex items-center gap-3">
      <img
        src="/ctech-shield.png"
        alt=""
        width={shieldW}
        height={shieldPx}
        className={`${shield} w-auto shrink-0 object-contain`}
      />
      <div className="leading-tight">
        <div className={`${wordmark} font-bold tracking-tight ${wordColor}`}>C-TECH</div>
        <div
          className={`${sub} font-medium uppercase ${subColor}`}
          style={{ letterSpacing: "0.25em" }}
        >
          Automotive
        </div>
      </div>
    </div>
  );
}
