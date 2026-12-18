import { useEffect, useRef, useState } from "react";
import { Box } from "@mui/material";
import { keyframes } from "@mui/system";
import { describe, type Weather } from "./Weather";

/**
 * "Nisbot", the sign-in page mascot. It floats, blinks, waves hello and talks in a speech bubble;
 * its eyes follow the pointer, glance at the form while the phone is typed, cover up politely
 * while the password is typed, think while signing in and look sad on an error. Clicking it makes
 * it jump. All motion stops under prefers-reduced-motion.
 */
export type RobotMood = "idle" | "phone" | "password" | "busy" | "error";

const float = keyframes`0%,100% { transform: translateY(0); } 50% { transform: translateY(-9px); }`;
const shadow = keyframes`0%,100% { transform: scaleX(1); opacity: .45; } 50% { transform: scaleX(.8); opacity: .25; }`;
const blink = keyframes`0%,92%,100% { transform: scaleY(1); } 95% { transform: scaleY(.1); }`;
const glow = keyframes`0%,100% { opacity: .55; } 50% { opacity: 1; }`;
const wave = keyframes`0%,100% { transform: rotate(-128deg); } 50% { transform: rotate(-158deg); }`;
const jump = keyframes`0% { transform: translateY(0) rotate(0); } 30% { transform: translateY(-34px) rotate(-8deg); } 60% { transform: translateY(-34px) rotate(8deg); } 100% { transform: translateY(0) rotate(0); }`;
const pop = keyframes`from { opacity: 0; transform: translateY(6px) scale(.96); } to { opacity: 1; transform: none; }`;
const caret = keyframes`50% { opacity: 0; }`;

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Tashkent" }).format(new Date()));
  return h < 5 ? "Xayrli tun!" : h < 11 ? "Xayrli tong!" : h < 18 ? "Xayrli kun!" : "Xayrli kech!";
}

const MOOD_TEXT: Record<Exclude<RobotMood, "idle">, string> = {
  phone: "Raqamingizni yozing, men kutaman…",
  password: "Ko‘rmayapman, ko‘rmayapman!",
  busy: "Tekshiryapman…",
  error: "Voy… Qaytadan urinib ko‘ring",
};

/** Typewriter: reveals `text` letter by letter. */
function useTyped(text: string) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setN(text.length);
    const t = setInterval(() => setN((v) => (v >= text.length ? (clearInterval(t), v) : v + 1)), 38);
    return () => clearInterval(t);
  }, [text]);
  return text.slice(0, n);
}

/** `onLight`: the robot sits on a white background, so its shell gets a tint and an outline. */
export function Robot({ mood = "idle", weather, size = 150, onLight = false }: { mood?: RobotMood; weather?: Weather | null; size?: number; onLight?: boolean }) {
  const gid = onLight ? "rb-shell-l" : "rb-shell";
  const edge = onLight ? { stroke: "#818CF8", strokeWidth: 2 } : {};
  const ref = useRef<SVGSVGElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [line, setLine] = useState(0);
  const [hop, setHop] = useState(0);
  const [waving, setWaving] = useState(true);

  // Eyes follow the pointer (throttled to one update per frame).
  useEffect(() => {
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        const dx = e.clientX - (r.left + r.width / 2),
          dy = e.clientY - (r.top + r.height * 0.33);
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, d / 260);
        setLook({ x: (dx / d) * 6 * k, y: (dy / d) * 4 * k });
      });
    };
    window.addEventListener("pointermove", move);
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, []);

  // Waves hello for a few seconds, then again every 12 s.
  useEffect(() => {
    const stop = setTimeout(() => setWaving(false), 3200);
    const again = setInterval(() => {
      setWaving(true);
      setTimeout(() => setWaving(false), 2400);
    }, 12000);
    return () => {
      clearTimeout(stop);
      clearInterval(again);
    };
  }, []);

  const lines = [
    `Salom! ${greeting()}`,
    "Men Nisbot — EduNIS yordamchisi",
    ...(weather ? [`Namanganda hozir ${weather.temp > 0 ? "+" : ""}${weather.temp}°C, ${describe(weather.code, weather.day).label.toLowerCase()}`] : []),
    "Jurnal, baholar, davomat — hammasi shu yerda",
    "Kirish uchun telefon va parolingizni yozing",
  ];
  useEffect(() => {
    if (mood !== "idle") return;
    const t = setInterval(() => setLine((l) => l + 1), 4600);
    return () => clearInterval(t);
  }, [mood]);
  const text = mood === "idle" ? lines[line % lines.length] : MOOD_TEXT[mood];
  const typed = useTyped(text);

  const eye = mood === "phone" ? { x: 6, y: 3 } : mood === "busy" ? { x: 0, y: -4 } : look;
  const cover = mood === "password";
  const sad = mood === "error";
  const happy = hop > 0;

  return (
    <Box sx={{ position: "relative", width: size * 2.1, height: size * 1.2, flexShrink: 0, "@media (prefers-reduced-motion: reduce)": { "& *": { animation: "none !important", transition: "none !important" } } }}>
      {/* Speech bubble */}
      <Box
        key={text}
        role="status"
        aria-live="polite"
        sx={{
          position: "absolute",
          left: size * 0.86,
          top: 0,
          maxWidth: size * 1.22,
          px: 1.5,
          py: 1,
          borderRadius: "14px 14px 14px 4px",
          bgcolor: "rgba(255,255,255,.96)",
          color: "#0F172A",
          fontSize: "0.82rem",
          fontWeight: 600,
          lineHeight: 1.35,
          boxShadow: "0 10px 30px -10px rgba(37,99,235,.55)",
          animation: `${pop} .25s ease-out`,
          minHeight: 28,
        }}
      >
        {typed}
        <Box component="span" sx={{ display: "inline-block", width: "2px", height: "0.95em", ml: "2px", verticalAlign: "-2px", bgcolor: "#2563EB", animation: `${caret} 1s steps(1) infinite` }} />
      </Box>

      <Box
        component="svg"
        ref={ref}
        viewBox="0 0 200 220"
        width={size}
        height={size * 1.1}
        role="img"
        aria-label="EduNIS yordamchi roboti"
        onClick={() => setHop((h) => h + 1)}
        sx={{ position: "absolute", left: 0, bottom: 0, cursor: "pointer", overflow: "visible", userSelect: "none", WebkitTapHighlightColor: "transparent" }}
      >
        <defs>
          <linearGradient id="rb-shell" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#F8FAFC" />
            <stop offset="1" stopColor="#C7D2FE" />
          </linearGradient>
          <linearGradient id="rb-shell-l" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#E0E7FF" />
            <stop offset="1" stopColor="#A5B4FC" />
          </linearGradient>
          <linearGradient id="rb-visor" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#0B1B3D" />
            <stop offset="1" stopColor="#1E1B4B" />
          </linearGradient>
          <radialGradient id="rb-core">
            <stop offset="0" stopColor="#BFDBFE" />
            <stop offset=".55" stopColor="#3B82F6" />
            <stop offset="1" stopColor="#6366F1" stopOpacity="0" />
          </radialGradient>
          <filter id="rb-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <Box component="ellipse" cx={100} cy={212} rx={42} ry={6} fill={onLight ? "#6366F1" : "#020617"} sx={{ transformOrigin: "100px 212px", animation: `${shadow} 3.2s ease-in-out infinite` }} />

        <Box component="g" sx={{ animation: `${float} 3.2s ease-in-out infinite` }}>
          <Box component="g" key={hop} sx={{ transformOrigin: "100px 200px", animation: hop ? `${jump} .7s cubic-bezier(.3,1.4,.6,1)` : undefined }} onAnimationEnd={() => setHop(0)}>
            {/* Antenna */}
            <line x1={100} y1={40} x2={100} y2={22} stroke="#A5B4FC" strokeWidth={3} strokeLinecap="round" />
            <Box component="circle" cx={100} cy={17} r={6} fill={sad ? "#F87171" : "#60A5FA"} filter="url(#rb-glow)" sx={{ animation: `${glow} ${mood === "busy" ? 0.4 : 1.6}s ease-in-out infinite` }} />

            {/* Body */}
            <rect x={90} y={106} width={20} height={10} rx={3} fill="#A5B4FC" />
            <rect x={62} y={114} width={76} height={64} rx={22} fill={`url(#${gid})`} {...edge} />
            <circle cx={100} cy={144} r={16} fill="#0B1B3D" />
            <Box component="circle" cx={100} cy={144} r={13} fill="url(#rb-core)" sx={{ animation: `${glow} 2.4s ease-in-out infinite` }} />
            <text x={100} y={148.5} textAnchor="middle" fontSize={12} fontWeight={800} fill="#fff" fontFamily="Lexend, sans-serif">
              N
            </text>

            {/* Head */}
            <circle cx={52} cy={74} r={7} fill="#A5B4FC" />
            <circle cx={148} cy={74} r={7} fill="#A5B4FC" />
            <rect x={55} y={38} width={90} height={70} rx={26} fill={`url(#${gid})`} {...edge} />
            <rect x={65} y={52} width={70} height={42} rx={17} fill="url(#rb-visor)" />
            <Box component="g" sx={{ transform: `translate(${eye.x}px, ${eye.y}px)`, transition: "transform .18s ease-out" }} filter="url(#rb-glow)">
              {happy ? (
                <>
                  <path d="M82 74 l5 -6 l5 6" stroke="#7DD3FC" strokeWidth={3.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M108 74 l5 -6 l5 6" stroke="#7DD3FC" strokeWidth={3.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </>
              ) : (
                <Box component="g" sx={{ transformBox: "fill-box", transformOrigin: "center", animation: `${blink} 4.2s ease-in-out infinite` }}>
                  <rect x={82} y={sad ? 68 : 64} width={10} height={sad ? 10 : 15} rx={5} fill="#7DD3FC" />
                  <rect x={108} y={sad ? 68 : 64} width={10} height={sad ? 10 : 15} rx={5} fill="#7DD3FC" />
                </Box>
              )}
              <path d={sad ? "M92 87 q8 -5 16 0" : "M92 84 q8 6 16 0"} stroke="#7DD3FC" strokeWidth={2.5} fill="none" strokeLinecap="round" />
            </Box>
            {/* Arms come last so the hands can cover the visor. Left arm (viewer's left) */}
            <Box component="g" sx={{ transformBox: "view-box", transformOrigin: "58px 128px", transform: cover ? "translate(12px, -20px) rotate(-158deg)" : sad ? "rotate(4deg)" : "rotate(14deg)", transition: "transform .45s cubic-bezier(.3,1.3,.5,1)" }}>
              <rect x={51} y={126} width={14} height={40} rx={7} fill={`url(#${gid})`} {...edge} />
              <circle cx={58} cy={170} r={10} fill="#E0E7FF" stroke="#A5B4FC" strokeWidth={2} />
            </Box>
            {/* Right arm: waves, or covers the eyes */}
            <Box
              component="g"
              sx={{
                transformBox: "view-box",
                transformOrigin: "142px 128px",
                transform: cover ? "translate(-12px, -20px) rotate(158deg)" : sad ? "rotate(-4deg)" : "rotate(-14deg)",
                transition: "transform .45s cubic-bezier(.3,1.3,.5,1)",
                animation: waving && mood === "idle" ? `${wave} .55s ease-in-out infinite` : undefined,
              }}
            >
              <rect x={135} y={126} width={14} height={40} rx={7} fill={`url(#${gid})`} {...edge} />
              <circle cx={142} cy={170} r={10} fill="#E0E7FF" stroke="#A5B4FC" strokeWidth={2} />
            </Box>

            <ellipse cx={76} cy={86} rx={5} ry={3} fill="#F472B6" opacity={0.35} />
            <ellipse cx={124} cy={86} rx={5} ry={3} fill="#F472B6" opacity={0.35} />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
