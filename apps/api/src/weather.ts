/**
 * Current weather in Namangan for the top-bar chip. Data comes from Open-Meteo (free, no key);
 * the server asks at most once every 10 minutes and shares the answer with everyone (the sign-in
 * page shows it too; it is public data), so browsers never contact a third party.
 */
import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";

const URL =
  "https://api.open-meteo.com/v1/forecast?latitude=40.9983&longitude=71.6726&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m&timezone=Asia%2FTashkent";
const TTL = 10 * 60 * 1000;

export type Weather = { city: string; temp: number; feels: number; code: number; day: boolean; wind: number; humidity: number; at: string };
let cache: { value: Weather; until: number } | null = null;
let pending: Promise<Weather> | null = null;

async function load(): Promise<Weather> {
  const r = await fetch(URL, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`open-meteo ${r.status}`);
  const j = (await r.json()) as { current?: Record<string, number | string> };
  const c = j.current;
  if (!c || typeof c.temperature_2m !== "number" || typeof c.weather_code !== "number") throw new Error("open-meteo: bad payload");
  return {
    city: "Namangan",
    temp: Math.round(c.temperature_2m),
    feels: Math.round(Number(c.apparent_temperature ?? c.temperature_2m)),
    code: c.weather_code,
    day: c.is_day === 1,
    wind: Math.round(Number(c.wind_speed_10m ?? 0)),
    humidity: Math.round(Number(c.relative_humidity_2m ?? 0)),
    at: String(c.time ?? ""),
  };
}

@Controller("api/weather")
export class WeatherController {
  @Get() async get() {
    if (cache && cache.until > Date.now()) return cache.value;
    try {
      pending ??= load().finally(() => (pending = null));
      const value = await pending;
      cache = { value, until: Date.now() + TTL };
      return value;
    } catch {
      // Keep showing the last reading for up to an hour if the weather service is down.
      if (cache && cache.until > Date.now() - 50 * 60 * 1000) return cache.value;
      throw new ServiceUnavailableException("Ob-havo ma’lumoti vaqtincha yo‘q");
    }
  }
}
