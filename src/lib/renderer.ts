/**
 * 단일 renderFrame 함수 — 라이브(rAF)와 추출(WebCodecs) 모두 공유
 * 완전 결정론적: tSeconds + data 만으로 픽셀 결정
 */

import type { DayForecast, WeatherIcon } from "./forecast";

export interface Layout {
  width: number;
  height: number;
}

// 애니메이션 타이밍 상수 (초)
const CARD_STAGGER = 0.15;
const CARD_APPEAR_DUR = 0.5;
const BAR_FILL_DELAY = 0.1;
const BAR_FILL_DUR = 0.6;

export function getAnimLoopLength(numCards: number): number {
  return (
    (numCards - 1) * CARD_STAGGER +
    CARD_APPEAR_DUR +
    BAR_FILL_DELAY +
    BAR_FILL_DUR +
    0.5
  );
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function progress(t: number, start: number, duration: number): number {
  return clamp((t - start) / duration, 0, 1);
}

const ICON_MAP: Record<WeatherIcon, string> = {
  sunny: "☀️",
  partly: "⛅",
  cloudy: "☁️",
  rain: "🌧️",
  snow: "❄️",
};

const COLORS = {
  bgTop: "#1E5EC8",
  bgBottom: "#091D4F",
  cardBg: "rgba(240,245,255,0.93)",
  todayCardBg: "rgba(255,255,255,0.97)",
  todayBadge: "#FFD24D",
  todayBadgeText: "#1a1a1a",
  tempMax: "#E8441A",
  tempMin: "#2B7FE8",
  weekday: "#0d1f3c",
  date: "#5a6a8a",
  label: "#3a4a6a",
  barBg: "rgba(190,205,230,0.45)",
  barGradTop: "#E8441A",
  barGradBottom: "#2B7FE8",
  title: "rgba(255,255,255,0.92)",
  titleSub: "rgba(255,255,255,0.60)",
};

function roundRect(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function renderFrame(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  tSeconds: number,
  data: DayForecast[],
  layout: Layout,
  isFallback = false
) {
  const { width: W, height: H } = layout;

  ctx.clearRect(0, 0, W, H);

  // ── 배경 그라데이션 ──
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, COLORS.bgTop);
  bgGrad.addColorStop(1, COLORS.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // ── 타이틀 ──
  const titleH = H * 0.13;
  const titleFont = Math.round(H * 0.052);
  const subFont = Math.round(H * 0.030);
  const SANS = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR",sans-serif';

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = COLORS.title;
  ctx.font = `700 ${titleFont}px ${SANS}`;
  ctx.fillText("주간 날씨", W * 0.05, titleH * 0.42);

  ctx.fillStyle = COLORS.titleSub;
  ctx.font = `400 ${subFont}px ${SANS}`;
  ctx.fillText("기상청 단기예보", W * 0.05, titleH * 0.42 + titleFont * 0.9);

  // ── 카드 영역 계산 ──
  const n = data.length;
  const areaLeft = W * 0.05;
  const areaRight = W * 0.95;
  const areaW = areaRight - areaLeft;
  const gap = W * 0.018;
  const cardW = (areaW - gap * (n - 1)) / n;
  const cardH = H * 0.80;
  const cardTop = titleH + (H - titleH - cardH) / 2;

  // 기온 공통 스케일 (전체 데이터 기준)
  const allMax = Math.max(...data.map((d) => d.tempMax));
  const allMin = Math.min(...data.map((d) => d.tempMin));
  const tempRange = Math.max(allMax - allMin, 4); // 최소 4도 범위 보장

  for (let i = 0; i < n; i++) {
    const day = data[i];
    const cx = areaLeft + i * (cardW + gap);

    // 카드 등장 진도
    const cardStart = i * CARD_STAGGER;
    const cardProg = easeOutCubic(progress(tSeconds, cardStart, CARD_APPEAR_DUR));
    const slideY = (1 - cardProg) * H * 0.055;

    ctx.save();
    ctx.globalAlpha = cardProg;
    ctx.translate(0, slideY);

    // ── 카드 그림자 ──
    ctx.shadowColor = "rgba(0,10,40,0.28)";
    ctx.shadowBlur = cardW * 0.12;
    ctx.shadowOffsetY = cardW * 0.05;

    // ── 카드 배경 ──
    roundRect(ctx, cx, cardTop, cardW, cardH, cardW * 0.08);
    ctx.fillStyle = day.isToday ? COLORS.todayCardBg : COLORS.cardBg;
    ctx.fill();

    if (day.isToday) {
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = COLORS.todayBadge;
      ctx.lineWidth = Math.max(2, cardW * 0.015);
      ctx.stroke();
    }

    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // ────────────────────────────────────────────
    // 카드 내부 레이아웃 — 위에서 아래로 명시적 계산
    // ────────────────────────────────────────────

    // 섹션별 높이 (cardH 기준 비율)
    const topPad    = cardH * 0.042;
    const badgeH    = cardH * 0.068;
    const badgeGap  = cardH * 0.018;
    const wdayH     = cardH * 0.120;  // 요일 폰트 라인 높이
    const wdayGap   = cardH * 0.004;
    const dateH     = cardH * 0.065;
    const dateGap   = cardH * 0.012;
    const emojiH    = cardH * 0.170;  // 이모지 라인 높이
    const emojiGap  = cardH * 0.006;
    const labelH    = cardH * 0.065;
    const labelGap  = cardH * 0.018;
    const maxTH     = cardH * 0.110;  // 최고 기온 라인 높이
    const maxTGap   = cardH * 0.012;
    // 바: 나머지 공간
    const barGap    = cardH * 0.012;
    const minTH     = cardH * 0.090;
    const botPad    = cardH * 0.040;

    // 위에서부터 쌓기
    let y = cardTop + topPad;

    // 오늘 배지
    if (day.isToday) {
      const bw = cardW * 0.58;
      const bx = cx + (cardW - bw) / 2;
      roundRect(ctx, bx, y, bw, badgeH, badgeH / 2);
      ctx.fillStyle = COLORS.todayBadge;
      ctx.fill();
      ctx.fillStyle = COLORS.todayBadgeText;
      ctx.font = `700 ${Math.round(badgeH * 0.60)}px ${SANS}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText("오늘", cx + cardW / 2, y + badgeH / 2);
      y += badgeH + badgeGap;
    }

    // 요일 — 오늘 카드는 배지가 "오늘"을 대신하므로 실제 요일(월~일) 표시
    const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
    const dateObj = new Date(day.date + "T00:00:00");
    const weekdayLabel = day.isToday
      ? WEEKDAYS[dateObj.getDay()]
      : day.weekday;
    ctx.fillStyle = COLORS.weekday;
    ctx.font = `700 ${Math.round(wdayH * 0.85)}px ${SANS}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    ctx.fillText(weekdayLabel, cx + cardW / 2, y);
    y += wdayH + wdayGap;

    // 날짜
    const [, mm, dd] = day.date.split("-");
    ctx.fillStyle = COLORS.date;
    ctx.font = `400 ${Math.round(dateH * 0.80)}px ${SANS}`;
    ctx.fillText(`${parseInt(mm)}/${parseInt(dd)}`, cx + cardW / 2, y);
    y += dateH + dateGap;

    // 이모지
    ctx.font = `${Math.round(emojiH * 0.85)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.fillStyle = "#000";
    ctx.fillText(ICON_MAP[day.icon], cx + cardW / 2, y);
    y += emojiH + emojiGap;

    // 날씨 상태 라벨
    ctx.fillStyle = COLORS.label;
    ctx.font = `500 ${Math.round(labelH * 0.78)}px ${SANS}`;
    ctx.fillText(day.label, cx + cardW / 2, y);
    y += labelH + labelGap;

    // 최고 기온
    ctx.fillStyle = COLORS.tempMax;
    ctx.font = `700 ${Math.round(maxTH * 0.88)}px ${SANS}`;
    ctx.fillText(`${day.tempMax}°`, cx + cardW / 2, y);
    y += maxTH + maxTGap;

    // 온도 바 영역: y(현재) ~ cardTop + cardH - botPad - minTH - barGap
    const barTop    = y;
    const barBottom = cardTop + cardH - botPad - minTH - barGap;
    const barAreaH  = Math.max(barBottom - barTop, 4);

    const barW = cardW * 0.22;
    const barX = cx + (cardW - barW) / 2;
    const barRadius = barW / 2;

    // 바 배경
    roundRect(ctx, barX, barTop, barW, barAreaH, barRadius);
    ctx.fillStyle = COLORS.barBg;
    ctx.fill();

    // 온도 범위 계산 (공통 축)
    // 최소 2도 시각 범위 보장 (max === min 대응)
    const effectiveMax = day.tempMax === day.tempMin ? day.tempMax + 1 : day.tempMax;
    const effectiveMin = day.tempMax === day.tempMin ? day.tempMin - 1 : day.tempMin;
    const maxFrac = (effectiveMax - allMin) / tempRange;
    const minFrac = (effectiveMin - allMin) / tempRange;

    // 바 채움 애니메이션
    const barStart = i * CARD_STAGGER + CARD_APPEAR_DUR + BAR_FILL_DELAY;
    const barProg  = easeOutCubic(progress(tSeconds, barStart, BAR_FILL_DUR));

    // 아래(최저)에서 위(최고)로 자라는 애니메이션
    // barProg=0 → 바 높이 0, barProg=1 → 전체 범위 표시
    const rangeH = (maxFrac - minFrac) * barAreaH;
    const filledH = rangeH * barProg;
    const fillBottom = barBottom - minFrac * barAreaH;  // 최저 기온 위치
    const fillTop    = fillBottom - filledH;            // 애니메이션으로 위로 자람

    if (barProg > 0.005 && filledH > 0.5) {
      const barGradient = ctx.createLinearGradient(0, fillTop, 0, fillBottom);
      barGradient.addColorStop(0, COLORS.barGradTop);
      barGradient.addColorStop(1, COLORS.barGradBottom);
      roundRect(ctx, barX, fillTop, barW, filledH, barRadius);
      ctx.fillStyle = barGradient;
      ctx.fill();
    }

    // 최저 기온
    ctx.fillStyle = COLORS.tempMin;
    ctx.font = `500 ${Math.round(minTH * 0.78)}px ${SANS}`;
    ctx.textBaseline = "top";
    ctx.fillText(
      `${day.tempMin}°`,
      cx + cardW / 2,
      cardTop + cardH - botPad - minTH
    );

    ctx.restore();
  }

  // ── 폴백 안내 배지 ──
  if (isFallback) {
    ctx.save();
    ctx.globalAlpha = 0.78;
    const bh = H * 0.038;
    const bp = W * 0.014;
    const fs = Math.round(bh * 0.56);
    ctx.font = `500 ${fs}px ${SANS}`;
    const text = "📡 예시 데이터로 표시 중";
    const tw = ctx.measureText(text).width;
    const bx = W - tw - bp * 2 - W * 0.015;
    const by = H - bh - H * 0.02;
    roundRect(ctx, bx, by, tw + bp * 2, bh, bh / 2);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, bx + (tw + bp * 2) / 2, by + bh / 2);
    ctx.restore();
  }
}
