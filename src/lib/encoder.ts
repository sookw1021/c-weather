/**
 * WebCodecs + mp4-muxer 기반 MP4 추출
 */

import type { DayForecast } from "./forecast";
import { renderFrame, getAnimLoopLength, type Layout } from "./renderer";
import { Muxer, ArrayBufferTarget } from "mp4-muxer";

export interface EncodeOptions {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  loop: boolean;
  isFallback: boolean;
}

export interface EncodeProgress {
  frame: number;
  total: number;
  done: boolean;
  cancelled: boolean;
  error?: string;
}

export type ProgressCallback = (p: EncodeProgress) => void;

export async function encodeToMp4(
  data: DayForecast[],
  options: EncodeOptions,
  onProgress: ProgressCallback,
  signal: AbortSignal
): Promise<Blob | null> {
  const { width, height, fps, durationSec, loop, isFallback } = options;
  const layout: Layout = { width, height };

  const totalFrames = Math.round(durationSec * fps);
  const loopLen = getAnimLoopLength(data.length);

  // 코덱 지원 확인 — Level 4.0 (1080p/60fps), 4.2 (1440p) 순서로 시도
  const codecCandidates = [
    "avc1.640028", // H.264 High Profile Level 4.0
    "avc1.64002a", // H.264 High Profile Level 4.2
    "avc1.42E01E", // H.264 Baseline Profile Level 3.0 (폴백)
  ];
  let codec = "";
  for (const c of codecCandidates) {
    const result = await VideoEncoder.isConfigSupported({
      codec: c,
      width,
      height,
      framerate: fps,
      bitrate: Math.max(2_000_000, width * height * fps * 0.08),
    });
    if (result.supported) {
      codec = c;
      break;
    }
  }
  if (!codec) {
    throw new Error("VideoEncoder: 지원되는 H.264 코덱을 찾을 수 없습니다. 최신 Chrome을 사용해 주세요.");
  }

  // 렌더용 오프스크린 캔버스 (colorSpace 명시)
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", {
    colorSpace: "srgb",
    willReadFrequently: false,
  }) as OffscreenCanvasRenderingContext2D;

  if (!ctx) {
    throw new Error("OffscreenCanvas 2D 컨텍스트를 생성할 수 없습니다.");
  }

  // mp4-muxer 초기화
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width,
      height,
    },
    fastStart: "in-memory",
  });

  // VideoEncoder 초기화
  // meta(decoderConfig / colorSpace 등)를 반드시 muxer에 함께 전달해야 한다
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta ?? undefined);
    },
    error: (e) => {
      console.error("[encoder] VideoEncoder error:", e);
    },
  });

  encoder.configure({
    codec,
    width,
    height,
    framerate: fps,
    bitrate: Math.max(2_000_000, width * height * fps * 0.08),
    avc: { format: "annexb" },
  });

  const GOP = fps * 2; // 2초마다 키프레임

  for (let i = 0; i < totalFrames; i++) {
    if (signal.aborted) {
      encoder.close();
      onProgress({ frame: i, total: totalFrames, done: false, cancelled: true });
      return null;
    }

    // 백프레셔 관리
    while (encoder.encodeQueueSize > 10) {
      await new Promise<void>((r) => setTimeout(r, 5));
    }

    const t = loop ? (i / fps) % loopLen : i / fps;
    renderFrame(ctx, t, data, layout, isFallback);

    // OffscreenCanvas → ImageBitmap 경유로 VideoFrame 생성
    // (OffscreenCanvas를 직접 VideoFrame에 넘기면 colorSpace를 읽지 못하는 Chrome 버그 우회)
    const bitmap = canvas.transferToImageBitmap();
    const videoFrame = new VideoFrame(bitmap, {
      timestamp: Math.round((i / fps) * 1_000_000), // μs
      duration: Math.round((1 / fps) * 1_000_000),
    });
    bitmap.close();

    encoder.encode(videoFrame, { keyFrame: i % GOP === 0 });
    videoFrame.close();

    onProgress({ frame: i + 1, total: totalFrames, done: false, cancelled: false });

    // 메인 스레드 양보 (프레임마다 UI 업데이트)
    if (i % 5 === 0) {
      await new Promise<void>((r) => setTimeout(r, 0));
    }
  }

  await encoder.flush();
  encoder.close();
  muxer.finalize();

  const blob = new Blob([target.buffer], { type: "video/mp4" });

  onProgress({ frame: totalFrames, total: totalFrames, done: true, cancelled: false });

  return blob;
}

export function isWebCodecsSupported(): boolean {
  return (
    typeof VideoEncoder !== "undefined" &&
    typeof VideoFrame !== "undefined" &&
    typeof OffscreenCanvas !== "undefined"
  );
}
