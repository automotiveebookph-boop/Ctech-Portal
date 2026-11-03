import type { DamagePin } from "@/lib/inspection";

// Top-down car drawing for marking existing body damage. Pin x/y are 0..1 of
// the drawing, so they land in the same spot at any screen size.
export function CarOutline({ pins, onTap, activeIndex }: { pins: DamagePin[]; onTap?: (x: number, y: number) => void; activeIndex?: number | null }) {
  return (
    <div className="relative w-full select-none" style={{ aspectRatio: "2 / 1" }}>
      <svg
        viewBox="0 0 200 100"
        className={`absolute inset-0 h-full w-full ${onTap ? "cursor-crosshair" : ""}`}
        onClick={(e) => {
          if (!onTap) return;
          const r = e.currentTarget.getBoundingClientRect();
          onTap((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
        }}
        role={onTap ? "button" : "img"}
        aria-label={onTap ? "Tap where the damage is" : "Car diagram with damage marks"}
      >
        <g fill="none" stroke="#334155" strokeWidth="1.6" strokeLinejoin="round">
          {/* wheels */}
          <rect x="38" y="8" width="24" height="9" rx="3" fill="#cbd5e1" />
          <rect x="38" y="83" width="24" height="9" rx="3" fill="#cbd5e1" />
          <rect x="138" y="8" width="24" height="9" rx="3" fill="#cbd5e1" />
          <rect x="138" y="83" width="24" height="9" rx="3" fill="#cbd5e1" />
          {/* body */}
          <path d="M22 30 Q22 14 44 13 L160 13 Q182 14 184 30 L186 70 Q184 86 160 87 L44 87 Q22 86 22 70 Z" fill="#f8fafc" />
          {/* hood + trunk lines */}
          <path d="M58 16 Q50 50 58 84" />
          <path d="M156 16 Q164 50 156 84" />
          {/* windshield, roof, rear glass */}
          <path d="M66 22 L84 26 L84 74 L66 78 Q60 50 66 22 Z" fill="#e2e8f0" />
          <rect x="88" y="26" width="42" height="48" rx="4" />
          <path d="M134 26 L148 23 Q153 50 148 77 L134 74 Z" fill="#e2e8f0" />
          {/* mirrors */}
          <path d="M70 13 L66 6 L76 9" />
          <path d="M70 87 L66 94 L76 91" />
        </g>
        <text x="6" y="53" fontSize="7" fill="#64748b" transform="rotate(-90 6 50)" textAnchor="middle">FRONT</text>
        <text x="196" y="53" fontSize="7" fill="#64748b" transform="rotate(90 196 50)" textAnchor="middle">REAR</text>
      </svg>
      {pins.map((p, i) => (
        <span
          key={i}
          className={`pointer-events-none absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-xs font-bold text-white shadow ${activeIndex === i ? "ring-4 ring-red-300" : ""}`}
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, backgroundColor: "#DC2626" }}
        >
          {i + 1}
        </span>
      ))}
    </div>
  );
}
