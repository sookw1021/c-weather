"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { dfsXyConv, SEOUL_LAT, SEOUL_LON } from "@/lib/dfs";
import { getBaseDateTime } from "@/lib/basetime";
import { fetchWeatherData, getFallbackData } from "@/lib/forecast";
import type { DayForecast } from "@/lib/forecast";
import { renderFrame, getAnimLoopLength } from "@/lib/renderer";
import { encodeToMp4, isWebCodecsSupported } from "@/lib/encoder";

type ResolutionKey = "1280x720" | "1920x1080" | "2560x1440";
const RESOLUTIONS: Record<ResolutionKey, { w: number; h: number }> = {
  "1280x720": { w: 1280, h: 720 },
  "1920x1080": { w: 1920, h: 1080 },
  "2560x1440": { w: 2560, h: 1440 },
};

export default function WeatherApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const pausedAtRef = useRef<number>(0);

  const [data, setData] = useState<DayForecast[]>([]);
  const [isFallback, setIsFallback] = useState(false);
  const [loading, setLoading] = useState(true);

  // 위치 입력
  const [lat, setLat] = useState(String(SEOUL_LAT));
  const [lon, setLon] = useState(String(SEOUL_LON));

  // 내보내기 옵션
  const [resolution, setResolution] = useState<ResolutionKey>("1920x1080");
  const [fps, setFps] = useState(30);
  const [durationSec, setDurationSec] = useState(5);
  const [loopVideo, setLoopVideo] = useState(true);
  const [showFallbackBadge, setShowFallbackBadge] = useState(true);

  // 인코딩 상태
  const [encoding, setEncoding] = useState(false);
  const [encProgress, setEncProgress] = useState({ frame: 0, total: 0 });
  const abortRef = useRef<AbortController | null>(null);

  const [webCodecsOk, setWebCodecsOk] = useState(true); // 서버에서는 true로 렌더, 클라에서 확인

  useEffect(() => {
    setWebCodecsOk(isWebCodecsSupported());
  }, []);

  // 캔버스 크기를 컨테이너에 맞게 조정
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 1280, h: 720 });

  useEffect(() => {
    function updateSize() {
      if (!containerRef.current) return;
      const cw = containerRef.current.clientWidth;
      const w = Math.min(cw, 1280);
      setCanvasSize({ w, h: Math.round(w * (9 / 16)) });
    }
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  // 애니메이션 루프
  const startAnimation = useCallback(() => {
    if (data.length === 0) return;
    cancelAnimationFrame(rafRef.current);
    startTimeRef.current = performance.now();
    pausedAtRef.current = 0;

    function loop(now: number) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const tSec = (now - startTimeRef.current) / 1000;
      renderFrame(ctx, tSec, data, { width: canvas.width, height: canvas.height }, isFallback);
      rafRef.current = requestAnimationFrame(loop);
    }
    rafRef.current = requestAnimationFrame(loop);
  }, [data, isFallback]);

  // 데이터 로드
  const loadData = useCallback(
    async (latVal: number, lonVal: number) => {
      setLoading(true);
      const { nx, ny } = dfsXyConv(latVal, lonVal);
      const { base_date, base_time } = getBaseDateTime();
      const result = await fetchWeatherData(nx, ny, base_date, base_time);
      setData(result.data);
      setIsFallback(result.isFallback);
      setLoading(false);
    },
    []
  );

  useEffect(() => {
    loadData(SEOUL_LAT, SEOUL_LON);
  }, [loadData]);

  useEffect(() => {
    if (data.length > 0 && !loading) {
      startAnimation();
    }
    return () => cancelAnimationFrame(rafRef.current);
  }, [data, loading, startAnimation]);

  // 지역 변경
  function handleLocationChange(e: React.FormEvent) {
    e.preventDefault();
    const latN = parseFloat(lat);
    const lonN = parseFloat(lon);
    if (isNaN(latN) || isNaN(lonN)) return;
    cancelAnimationFrame(rafRef.current);
    loadData(latN, lonN);
  }

  // MP4 내보내기
  async function handleExport() {
    if (!data.length || encoding) return;
    const { w, h } = RESOLUTIONS[resolution];
    abortRef.current = new AbortController();
    setEncoding(true);
    setEncProgress({ frame: 0, total: Math.round(durationSec * fps) });

    try {
      const blob = await encodeToMp4(
        data,
        {
          width: w,
          height: h,
          fps,
          durationSec,
          loop: loopVideo,
          isFallback: isFallback && showFallbackBadge,
        },
        (p) => {
          setEncProgress({ frame: p.frame, total: p.total });
          if (p.done || p.cancelled) {
            setEncoding(false);
          }
        },
        abortRef.current.signal
      );

      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `weather_${resolution}_${fps}fps.mp4`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error("[export]", err);
      alert(`내보내기 실패: ${(err as Error).message}`);
    } finally {
      setEncoding(false);
    }
  }

  function handleCancelExport() {
    abortRef.current?.abort();
  }

  // 프리셋 지역
  const presets = [
    { name: "서울", lat: 37.5665, lon: 126.978 },
    { name: "부산", lat: 35.1796, lon: 129.0756 },
    { name: "대구", lat: 35.8714, lon: 128.6014 },
    { name: "인천", lat: 37.4563, lon: 126.7052 },
    { name: "광주", lat: 35.1595, lon: 126.8526 },
    { name: "대전", lat: 36.3504, lon: 127.3845 },
    { name: "제주", lat: 33.4996, lon: 126.5312 },
  ];

  return (
    <div className="min-h-screen flex flex-col items-center" style={{ background: "linear-gradient(180deg, #1E5EC8 0%, #091D4F 100%)" }}>
      {/* 헤더 */}
      <header className="w-full max-w-5xl px-4 pt-6 pb-2 flex items-center justify-between">
        <div>
          <h1 className="text-white font-bold text-2xl tracking-tight">🌤 날씨 요일 카드</h1>
          <p className="text-blue-200 text-sm mt-0.5">기상청 단기예보 · 방송용 카드 UI · MP4 내보내기</p>
        </div>
        {isFallback && (
          <span className="text-xs bg-yellow-400 text-yellow-900 font-semibold px-3 py-1 rounded-full">
            📡 예시 데이터
          </span>
        )}
      </header>

      {/* 지역 선택 */}
      <section className="w-full max-w-5xl px-4 pb-3">
        <div className="flex flex-wrap gap-2 mb-3">
          {presets.map((p) => (
            <button
              key={p.name}
              onClick={() => {
                setLat(String(p.lat));
                setLon(String(p.lon));
                cancelAnimationFrame(rafRef.current);
                loadData(p.lat, p.lon);
              }}
              className="px-3 py-1 rounded-full text-sm font-medium transition-all"
              style={{
                background: lat === String(p.lat) ? "rgba(255,210,77,0.9)" : "rgba(255,255,255,0.15)",
                color: lat === String(p.lat) ? "#1a1a1a" : "#e0eaff",
                border: "1px solid rgba(255,255,255,0.25)",
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
        <form onSubmit={handleLocationChange} className="flex gap-2 items-center">
          <input
            type="text"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            placeholder="위도 (예: 37.5665)"
            className="flex-1 px-3 py-1.5 rounded-lg text-sm bg-white/10 text-white placeholder-blue-200 border border-white/20 focus:outline-none focus:border-white/50"
          />
          <input
            type="text"
            value={lon}
            onChange={(e) => setLon(e.target.value)}
            placeholder="경도 (예: 126.9780)"
            className="flex-1 px-3 py-1.5 rounded-lg text-sm bg-white/10 text-white placeholder-blue-200 border border-white/20 focus:outline-none focus:border-white/50"
          />
          <button
            type="submit"
            className="px-4 py-1.5 bg-blue-400 hover:bg-blue-300 text-white rounded-lg text-sm font-semibold transition-colors"
          >
            조회
          </button>
        </form>
      </section>

      {/* 캔버스 영역 */}
      <div ref={containerRef} className="w-full max-w-5xl px-4">
        <div
          className="relative w-full rounded-2xl overflow-hidden"
          style={{
            aspectRatio: "16/9",
            boxShadow: "0 8px 40px rgba(0,0,40,0.5)",
          }}
        >
          {loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center z-10"
              style={{ background: "linear-gradient(180deg, #1E5EC8 0%, #091D4F 100%)" }}>
              <div className="text-white text-lg font-semibold animate-pulse">날씨 데이터 불러오는 중…</div>
              <div className="mt-3 w-8 h-8 border-4 border-white/30 border-t-white rounded-full animate-spin" />
            </div>
          )}
          <canvas
            ref={canvasRef}
            width={canvasSize.w}
            height={canvasSize.h}
            className="w-full h-full"
            style={{ display: "block" }}
          />
        </div>
      </div>

      {/* 컨트롤 */}
      <section className="w-full max-w-5xl px-4 mt-4 mb-8">
        <div className="rounded-2xl p-5" style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)" }}>
          {/* 재생 버튼 */}
          <div className="flex items-center gap-3 mb-5">
            <button
              onClick={startAnimation}
              disabled={loading || data.length === 0}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-all disabled:opacity-40"
              style={{ background: "rgba(255,255,255,0.9)", color: "#1E5EC8" }}
            >
              ▶ 다시 재생
            </button>
            {data.length > 0 && (
              <span className="text-blue-200 text-sm">
                총 애니메이션 길이: {getAnimLoopLength(data.length).toFixed(1)}초
              </span>
            )}
          </div>

          {/* 내보내기 옵션 */}
          <div className="border-t border-white/10 pt-4">
            <h3 className="text-white font-semibold text-sm mb-3">📹 MP4 내보내기 옵션</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
              <div>
                <label className="text-blue-200 text-xs block mb-1">해상도</label>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as ResolutionKey)}
                  className="w-full px-2 py-1.5 rounded-lg text-sm bg-white/10 text-white border border-white/20 focus:outline-none"
                >
                  <option value="1280x720">1280×720 (HD)</option>
                  <option value="1920x1080">1920×1080 (FHD)</option>
                  <option value="2560x1440">2560×1440 (QHD)</option>
                </select>
              </div>
              <div>
                <label className="text-blue-200 text-xs block mb-1">프레임률 (fps)</label>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-lg text-sm bg-white/10 text-white border border-white/20 focus:outline-none"
                >
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                </select>
              </div>
              <div>
                <label className="text-blue-200 text-xs block mb-1">길이 (초)</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full px-2 py-1.5 rounded-lg text-sm bg-white/10 text-white border border-white/20 focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-blue-200">
                  <input
                    type="checkbox"
                    checked={loopVideo}
                    onChange={(e) => setLoopVideo(e.target.checked)}
                    className="rounded"
                  />
                  애니메이션 루프
                </label>
                {isFallback && (
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-blue-200">
                    <input
                      type="checkbox"
                      checked={showFallbackBadge}
                      onChange={(e) => setShowFallbackBadge(e.target.checked)}
                      className="rounded"
                    />
                    영상에 "예시 데이터" 표기
                  </label>
                )}
              </div>
            </div>

            {/* 총 프레임 수 안내 */}
            <p className="text-blue-300 text-xs mb-3">
              총 {Math.round(durationSec * fps)}프레임 ({durationSec}초 × {fps}fps)
              &nbsp;·&nbsp;출력: {RESOLUTIONS[resolution].w}×{RESOLUTIONS[resolution].h}
            </p>

            {/* 인코딩 진행 */}
            {encoding && (
              <div className="mb-3">
                <div className="flex items-center justify-between text-xs text-blue-200 mb-1">
                  <span>인코딩 중… {encProgress.frame} / {encProgress.total} 프레임</span>
                  <button
                    onClick={handleCancelExport}
                    className="text-red-300 hover:text-red-200 font-semibold"
                  >
                    취소
                  </button>
                </div>
                <div className="h-2 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.1)" }}>
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${encProgress.total > 0 ? (encProgress.frame / encProgress.total) * 100 : 0}%`,
                      background: "linear-gradient(90deg, #4A9BFF, #FF6B4A)",
                    }}
                  />
                </div>
              </div>
            )}

            {/* 내보내기 버튼 */}
            {!webCodecsOk ? (
              <div className="text-yellow-300 text-sm bg-yellow-900/30 rounded-lg px-4 py-2">
                ⚠️ 이 브라우저는 MP4 추출을 지원하지 않습니다. 최신 Chrome을 권장합니다.
              </div>
            ) : (
              <button
                onClick={handleExport}
                disabled={encoding || loading || data.length === 0}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-sm transition-all disabled:opacity-40"
                style={{
                  background: encoding ? "rgba(255,255,255,0.2)" : "linear-gradient(90deg, #FF6B4A, #FFD24D)",
                  color: encoding ? "#ffffff" : "#1a1a1a",
                }}
              >
                {encoding ? "⏳ 인코딩 중…" : "⬇ MP4 내보내기"}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
