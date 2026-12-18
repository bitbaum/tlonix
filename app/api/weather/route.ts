import { createWeather, handleWeather } from "@/lib/weather";

export const dynamic = "force-dynamic";

// One cache for the process: a cell is asked for upstream once in ten minutes.
const weatherAt = createWeather();

export function GET(request: Request) {
  return handleWeather(request, weatherAt);
}
