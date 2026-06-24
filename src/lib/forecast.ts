/**
 * 기상청 단기예보 응답 → DayForecast[] 요약
 */

export type WeatherIcon = "rain" | "snow" | "cloudy" | "partly" | "sunny";

export interface DayForecast {
  date: string;       // YYYY-MM-DD
  isToday: boolean;
  weekday: string;    // 오늘 | 월~일
  tempMax: number;    // ℃ 정수
  tempMin: number;
  icon: WeatherIcon;
  label: string;      // 비 | 눈 | 흐림 | 구름많음 | 맑음
}

interface FcstItem {
  baseDate: string;
  baseTime: string;
  category: string;
  fcstDate: string;
  fcstTime: string;
  fcstValue: string;
  nx: number;
  ny: number;
}

const WEEKDAY_MAP = ["일", "월", "화", "수", "목", "금", "토"];

function parseDate(yyyymmdd: string): Date {
  const y = parseInt(yyyymmdd.slice(0, 4));
  const m = parseInt(yyyymmdd.slice(4, 6)) - 1;
  const d = parseInt(yyyymmdd.slice(6, 8));
  return new Date(y, m, d);
}

function toDateString(yyyymmdd: string): string {
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

function getTodayKST(): string {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function determineIcon(
  skyMap: Map<string, number[]>,
  ptyMap: Map<string, number[]>,
  fcstDate: string
): { icon: WeatherIcon; label: string } {
  const skyVals = skyMap.get(fcstDate) ?? [];
  const ptyVals = ptyMap.get(fcstDate) ?? [];

  // 낮 시간대(1200, 1500)에 가중치 부여: 대표 PTY
  const ptyNonZero = ptyVals.filter((v) => v !== 0);
  const ptyRain = ptyNonZero.filter((v) => v === 1 || v === 4);
  const ptyRainSnow = ptyNonZero.filter((v) => v === 2);
  const ptySnow = ptyNonZero.filter((v) => v === 3);

  if (ptyNonZero.length > 0 && ptyNonZero.length >= ptyVals.length * 0.3) {
    if (ptySnow.length >= ptyRain.length && ptySnow.length >= ptyRainSnow.length) {
      return { icon: "snow", label: "눈" };
    }
    if (ptyRainSnow.length > ptyRain.length) {
      return { icon: "rain", label: "비/눈" };
    }
    return { icon: "rain", label: "비" };
  }

  // 강수 없음 → SKY 기준
  const skyDaytime = skyVals.filter((_, i) => {
    return true; // 전체 평균 사용 (낮 가중치는 데이터가 충분할 때 적용)
  });

  if (skyDaytime.length === 0) return { icon: "sunny", label: "맑음" };

  const avgSky = skyDaytime.reduce((a, b) => a + b, 0) / skyDaytime.length;

  if (avgSky >= 3.5) return { icon: "cloudy", label: "흐림" };
  if (avgSky >= 2.5) return { icon: "partly", label: "구름많음" };
  return { icon: "sunny", label: "맑음" };
}

export function summarizeForecast(items: FcstItem[]): DayForecast[] {
  const todayStr = getTodayKST();

  // 날짜별 데이터 수집
  const tmpMap = new Map<string, number[]>();
  const tmnMap = new Map<string, number>();
  const tmxMap = new Map<string, number>();
  const skyMap = new Map<string, number[]>();
  const ptyMap = new Map<string, number[]>();

  for (const item of items) {
    const d = item.fcstDate;
    const val = parseFloat(item.fcstValue);
    if (isNaN(val)) continue;

    switch (item.category) {
      case "TMP":
        if (!tmpMap.has(d)) tmpMap.set(d, []);
        tmpMap.get(d)!.push(val);
        break;
      case "TMN":
        tmnMap.set(d, val);
        break;
      case "TMX":
        tmxMap.set(d, val);
        break;
      case "SKY":
        if (!skyMap.has(d)) skyMap.set(d, []);
        skyMap.get(d)!.push(val);
        break;
      case "PTY":
        if (!ptyMap.has(d)) ptyMap.set(d, []);
        ptyMap.get(d)!.push(val);
        break;
    }
  }

  // 오늘 이후 날짜만, 최대 5일
  const dates = Array.from(
    new Set([
      ...tmpMap.keys(),
      ...tmnMap.keys(),
      ...tmxMap.keys(),
    ])
  )
    .filter((d) => d >= todayStr)
    .sort()
    .slice(0, 5);

  return dates.map((d) => {
    const dateObj = parseDate(d);
    const isToday = d === todayStr;
    const weekday = isToday ? "오늘" : WEEKDAY_MAP[dateObj.getDay()];

    const tmps = tmpMap.get(d) ?? [];
    const tempMin = tmnMap.has(d)
      ? Math.round(tmnMap.get(d)!)
      : tmps.length > 0
      ? Math.round(Math.min(...tmps))
      : 0;
    const tempMax = tmxMap.has(d)
      ? Math.round(tmxMap.get(d)!)
      : tmps.length > 0
      ? Math.round(Math.max(...tmps))
      : 0;

    const { icon, label } = determineIcon(skyMap, ptyMap, d);

    return {
      date: toDateString(d),
      isToday,
      weekday,
      tempMax,
      tempMin,
      icon,
      label,
    };
  });
}

// 폴백 예시 데이터
export function getFallbackData(): DayForecast[] {
  const today = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const days: DayForecast[] = [];

  const icons: WeatherIcon[] = ["sunny", "partly", "cloudy", "rain", "sunny"];
  const labels = ["맑음", "구름많음", "흐림", "비", "맑음"];
  const maxTemps = [29, 27, 24, 22, 28];
  const minTemps = [19, 18, 17, 16, 18];

  for (let i = 0; i < 5; i++) {
    const d = new Date(today.getTime() + i * 86400000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");

    days.push({
      date: `${y}-${m}-${dd}`,
      isToday: i === 0,
      weekday: i === 0 ? "오늘" : WEEKDAY_MAP[d.getUTCDay()],
      tempMax: maxTemps[i],
      tempMin: minTemps[i],
      icon: icons[i],
      label: labels[i],
    });
  }

  return days;
}

export async function fetchWeatherData(
  nx: number,
  ny: number,
  base_date: string,
  base_time: string
): Promise<{ data: DayForecast[]; isFallback: boolean }> {
  try {
    const params = new URLSearchParams({
      nx: String(nx),
      ny: String(ny),
      base_date,
      base_time,
    });
    const res = await fetch(`/api/forecast?${params.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const items: FcstItem[] = json?.response?.body?.items?.item ?? [];
    if (items.length === 0) throw new Error("items empty");
    const data = summarizeForecast(items);
    if (data.length === 0) throw new Error("no days after summarize");
    return { data, isFallback: false };
  } catch (e) {
    console.warn("[fetchWeatherData] fallback:", (e as Error).message);
    return { data: getFallbackData(), isFallback: true };
  }
}
