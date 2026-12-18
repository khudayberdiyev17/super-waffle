import { useEffect, useState } from "react";
import { Box, ButtonBase, Stack, Tooltip, Typography } from "@mui/material";
import { keyframes } from "@mui/system";
import { api } from "./api";

export type Weather = { city: string; temp: number; feels: number; code: number; day: boolean; wind: number; humidity: number };
type Kind = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm";

/** WMO weather codes (Open-Meteo) → icon family and Uzbek label. */
export function describe(code: number, day: boolean): { kind: Kind; label: string } {
  if (code === 0) return { kind: "clear", label: day ? "Ochiq, quyoshli" : "Ochiq osmon" };
  if (code === 1) return { kind: "partly", label: "Asosan ochiq" };
  if (code === 2) return { kind: "partly", label: "Qisman bulutli" };
  if (code === 3) return { kind: "cloudy", label: "Bulutli" };
  if (code === 45 || code === 48) return { kind: "fog", label: "Tuman" };
  if (code >= 51 && code <= 57) return { kind: "drizzle", label: "Mayda yomg‘ir" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { kind: "rain", label: code >= 65 || code === 82 ? "Kuchli yomg‘ir" : "Yomg‘irli" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: "snow", label: code >= 75 || code === 86 ? "Kuchli qor" : "Qorli" };
  if (code >= 95) return { kind: "storm", label: "Momaqaldiroq" };
  return { kind: "cloudy", label: "Bulutli" };
}

const spin = keyframes`to { transform: rotate(360deg); }`;
const drift = keyframes`0%,100% { transform: translateX(0); } 50% { transform: translateX(2.5px); }`;
const fall = keyframes`0% { transform: translateY(-3px); opacity: 0; } 30% { opacity: 1; } 100% { transform: translateY(7px); opacity: 0; }`;
const flake = keyframes`0% { transform: translate(0,-3px); opacity: 0; } 30% { opacity: 1; } 100% { transform: translate(1.5px,7px); opacity: 0; }`;
const flash = keyframes`0%,86%,100% { opacity: 0; } 88%,92% { opacity: 1; }`;
const haze = keyframes`0%,100% { transform: translateX(-1.5px); } 50% { transform: translateX(1.5px); }`;

const SUN = "#F59E0B";
const MOON = "#FCD34D";
const CLOUD = "#94A3B8";
const CLOUD_LIGHT = "#CBD5E1";
const RAIN = "#3B82F6";

/** One small looping SVG per weather family. Motion stops under prefers-reduced-motion. */
function Icon({ kind, day, size = 30 }: { kind: Kind; day: boolean; size?: number }) {
  const sun = (cx: number, cy: number, r: number) =>
    day ? (
      <Box component="g" sx={{ transformOrigin: `${cx}px ${cy}px`, animation: `${spin} 14s linear infinite` }}>
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          return <line key={i} x1={cx + Math.cos(a) * (r + 2.5)} y1={cy + Math.sin(a) * (r + 2.5)} x2={cx + Math.cos(a) * (r + 5)} y2={cy + Math.sin(a) * (r + 5)} stroke={SUN} strokeWidth={2} strokeLinecap="round" />;
        })}
        <circle cx={cx} cy={cy} r={r} fill={SUN} />
      </Box>
    ) : (
      <path d={`M${cx + r * 0.3} ${cy - r} a${r} ${r} 0 1 0 ${r * 0.75} ${r * 1.55} a${r * 0.8} ${r * 0.8} 0 0 1 -${r * 0.75} -${r * 1.55}z`} fill={MOON} />
    );
  const cloud = (dx = 0, fill = CLOUD_LIGHT, anim = true) => (
    <Box component="g" sx={anim ? { animation: `${drift} 5s ease-in-out infinite` } : undefined}>
      <path transform={`translate(${dx} 0)`} d="M9 24h15a5 5 0 0 0 .6-9.96A7 7 0 0 0 11.2 12.6 5.7 5.7 0 0 0 9 24z" fill={fill} />
    </Box>
  );
  const drops = (n: number, snow = false) =>
    Array.from({ length: n }, (_, i) => {
      const x = 11 + i * (12 / Math.max(1, n - 1));
      return snow ? (
        <Box key={i} component="circle" cx={x} cy={27} r={1.4} fill="#E0F2FE" stroke={RAIN} strokeWidth={0.6} sx={{ animation: `${flake} 1.8s linear ${i * 0.45}s infinite` }} />
      ) : (
        <Box key={i} component="line" x1={x} y1={26} x2={x - 1} y2={29} stroke={RAIN} strokeWidth={1.8} strokeLinecap="round" sx={{ animation: `${fall} 1s linear ${i * 0.3}s infinite` }} />
      );
    });
  return (
    <Box
      component="svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden
      sx={{ display: "block", overflow: "visible", "@media (prefers-reduced-motion: reduce)": { "& *": { animation: "none !important" } } }}
    >
      {kind === "clear" && sun(16, 16, 6.5)}
      {kind === "partly" && (
        <>
          {sun(12, 11, 5)}
          {cloud(2)}
        </>
      )}
      {kind === "cloudy" && (
        <>
          <path d="M14 19h11a4 4 0 0 0 .4-7.97A5.5 5.5 0 0 0 15 10a4.5 4.5 0 0 0-1 9z" fill={CLOUD} />
          {cloud(-2)}
        </>
      )}
      {kind === "fog" && (
        <>
          {cloud(0, CLOUD, false)}
          {[26, 29].map((y, i) => (
            <Box key={y} component="line" x1={7 + i * 2} y1={y} x2={25 - i * 2} y2={y} stroke={CLOUD} strokeWidth={1.8} strokeLinecap="round" sx={{ animation: `${haze} ${3 + i}s ease-in-out infinite` }} />
          ))}
        </>
      )}
      {(kind === "drizzle" || kind === "rain") && (
        <>
          {drops(kind === "rain" ? 3 : 2)}
          {cloud(0, CLOUD, false)}
        </>
      )}
      {kind === "snow" && (
        <>
          {drops(3, true)}
          {cloud(0, CLOUD, false)}
        </>
      )}
      {kind === "storm" && (
        <>
          {cloud(0, "#64748B", false)}
          <Box component="path" d="M17 22l-3.5 5h3l-1.5 4 5-6h-3l1.5-3z" fill="#FACC15" sx={{ animation: `${flash} 3s linear infinite` }} />
        </>
      )}
    </Box>
  );
}

/**
* Top-bar weather button for Namangan: an animated icon only; hovering or focusing it shows the city,
 * temperature and conditions. Refreshes every 15 minutes; hides itself if the server has no data.
 */
/** Namangan weather from the server cache, refreshed every 15 minutes; null until loaded or if unavailable. */
export function useWeather() {
  const [w, setW] = useState<Weather | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api("weather")
        .then((v: Weather) => alive && setW(v))
        .catch(() => undefined);
    void load();
    const t = setInterval(load, 15 * 60 * 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  return w;
}

export function WeatherChip() {
  const w = useWeather();
  if (!w) return null;
  const d = describe(w.code, w.day);
  const temp = `${w.temp > 0 ? "+" : ""}${w.temp}°C`;
  const tip = (
    <Stack direction="row" gap={1.25} alignItems="center" sx={{ py: 0.5, pr: 0.5 }}>
      <Icon kind={d.kind} day={w.day} size={36} />
      <Box>
        <Typography sx={{ fontSize: "0.75rem", fontWeight: 600, opacity: 0.75, lineHeight: 1.2 }}>{w.city}</Typography>
        <Typography sx={{ fontSize: "1.15rem", fontWeight: 700, lineHeight: 1.2 }}>
          {temp} · {d.label}
        </Typography>
        <Typography sx={{ fontSize: "0.75rem", opacity: 0.75, lineHeight: 1.3 }}>
          Sezilishi {w.feels > 0 ? "+" : ""}
          {w.feels}° · Shamol {w.wind} km/soat · Namlik {w.humidity}%
        </Typography>
      </Box>
    </Stack>
  );
  return (
    <Tooltip title={tip} arrow placement="bottom-end" enterDelay={120} describeChild>
      <ButtonBase
        aria-label={`${w.city}: ${temp}, ${d.label}`}
        sx={{
          width: 34,
          height: 34,
          borderRadius: 2.5,
          border: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
          transition: "background-color .15s, border-color .15s",
          "&:hover": { bgcolor: "action.hover" },
          "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 },
        }}
      >
        <Icon kind={d.kind} day={w.day} size={26} />
      </ButtonBase>
    </Tooltip>
  );
}
