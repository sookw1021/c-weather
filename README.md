# 🌤 날씨 요일 카드

> 기상청 단기예보를 방송용 카드 UI로 보여주고, 캔버스 재렌더 기반 **MP4 영상으로 내보내는** 1페이지 웹앱

![demo](demo.gif)

---

## 주요 기능

| 기능 | 설명 |
|---|---|
| **주간 날씨 카드** | 오늘부터 최대 5일치 최고·최저 기온, 날씨 아이콘, 기온 막대 |
| **등장 애니메이션** | 카드 순차 슬라이드업 + 기온 막대 채움 (stagger 애니메이션) |
| **지역 선택** | 서울·부산·대구 등 프리셋 또는 직접 위·경도 입력 |
| **MP4 내보내기** | WebCodecs + mp4-muxer 기반, 해상도(HD/FHD/QHD)·fps(30/60)·길이 선택 |
| **폴백 데이터** | API 실패 시 예시 데이터로 자동 전환, 카드·영상 기능 그대로 유지 |

---

## 기술 스택

- **프레임워크**: [Next.js 16](https://nextjs.org) (App Router, TypeScript)
- **스타일**: [Tailwind CSS v4](https://tailwindcss.com)
- **렌더링**: HTML Canvas 단일 `renderFrame()` — 라이브(rAF)와 영상 추출이 동일한 코드 공유
- **영상 인코딩**: [WebCodecs API](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API) + [mp4-muxer](https://github.com/Vanilagy/mp4-muxer)
- **날씨 데이터**: [기상청 단기예보 API](https://www.data.go.kr) (`getVilageFcst`)

---

## 시작하기

### 사전 조건

- Node.js 18+
- [공공데이터포털](https://www.data.go.kr) 기상청 단기예보 API 인증키

### 설치

```bash
git clone https://github.com/<your-username>/c-weather.git
cd c-weather
npm install
```

### 환경변수 설정

프로젝트 루트에 `.env.local` 파일을 생성합니다.

```env
# Decoding 키 (URL 인코딩 전 원문)
SERVICE_KEY_DECODING=여기에_디코딩키_입력

# Encoding 키 (URL 인코딩된 키)
SERVICE_KEY_ENCODING=여기에_인코딩키_입력
```

> 키는 [공공데이터포털 마이페이지](https://www.data.go.kr/udf/selectPublicDataDetailView.do) → 개발계정 상세보기에서 확인할 수 있습니다.

### 실행

```bash
npm run dev
# http://localhost:3000
```

### 빌드

```bash
npm run build
npm start
```

---

## 구조

```
src/
├── app/
│   ├── page.tsx                 # 메인 페이지
│   ├── layout.tsx
│   └── api/forecast/route.ts   # 프록시 서버 (API 키 주입)
├── lib/
│   ├── dfs.ts                  # 위경도 → 기상청 격자(nx/ny) 변환 (LCC)
│   ├── basetime.ts             # KST 기준 base_date/time 산정
│   ├── forecast.ts             # API 호출 + DayForecast[] 요약
│   ├── renderer.ts             # 단일 renderFrame() — 애니메이션 & 추출 공유
│   └── encoder.ts              # WebCodecs + mp4-muxer MP4 인코더
└── components/
    └── WeatherApp.tsx          # 전체 UI 컴포넌트
```

---

## MP4 내보내기 방식

화면 녹화(MediaRecorder) 방식이 아닌 **캔버스 재렌더** 방식을 사용합니다.

```
for i in 0..N-1:
  renderFrame(offscreenCtx, i/fps % loopLen, data, layout)
  bitmap = canvas.transferToImageBitmap()
  frame = new VideoFrame(bitmap, { timestamp: i/fps * 1e6 })
  encoder.encode(frame, { keyFrame: i % GOP === 0 })

encoder.flush() → muxer.finalize() → Blob(.mp4) → 다운로드
```

- 모니터 주사율·탭 포커스와 무관하게 **프레임 정확도 일정**
- 같은 데이터·해상도·fps → 항상 동일한 출력 (결정론적)

---

## 브라우저 지원

| 브라우저 | 날씨 카드 | MP4 내보내기 |
|---|---|---|
| Chrome 94+ | ✅ | ✅ |
| Edge 94+ | ✅ | ✅ |
| Firefox | ✅ | ❌ (WebCodecs 미지원 안내) |
| Safari | ✅ | ❌ (WebCodecs 미지원 안내) |

---

## 라이선스

MIT
