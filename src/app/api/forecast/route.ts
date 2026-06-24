import { NextRequest, NextResponse } from "next/server";

const BASE_URL =
  "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst";

async function fetchForecast(
  serviceKey: string,
  isEncoded: boolean,
  nx: string,
  ny: string,
  base_date: string,
  base_time: string
) {
  const numOfRows = "1000";
  const pageNo = "1";
  const dataType = "JSON";

  let url: string;
  if (isEncoded) {
    url = `${BASE_URL}?serviceKey=${serviceKey}&numOfRows=${numOfRows}&pageNo=${pageNo}&dataType=${dataType}&base_date=${base_date}&base_time=${base_time}&nx=${nx}&ny=${ny}`;
  } else {
    const params = new URLSearchParams({
      numOfRows,
      pageNo,
      dataType,
      base_date,
      base_time,
      nx,
      ny,
    });
    url = `${BASE_URL}?serviceKey=${encodeURIComponent(serviceKey)}&${params.toString()}`;
  }

  const res = await fetch(url, { next: { revalidate: 600 } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const text = await res.text();

  // XML 오류 응답 감지
  if (text.trim().startsWith("<")) {
    throw new Error(`XML error response: ${text.slice(0, 200)}`);
  }

  const json = JSON.parse(text);
  const resultCode = json?.response?.header?.resultCode;
  if (resultCode !== "00") {
    throw new Error(`resultCode: ${resultCode} - ${json?.response?.header?.resultMsg}`);
  }

  return json;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const nx = searchParams.get("nx") ?? "60";
  const ny = searchParams.get("ny") ?? "127";
  const base_date = searchParams.get("base_date") ?? "";
  const base_time = searchParams.get("base_time") ?? "";

  if (!base_date || !base_time) {
    return NextResponse.json(
      { error: "base_date, base_time 파라미터가 필요합니다." },
      { status: 400 }
    );
  }

  const keyDecoding = process.env.SERVICE_KEY_DECODING ?? "";
  const keyEncoding = process.env.SERVICE_KEY_ENCODING ?? "";

  // ① Decoding 키 시도
  if (keyDecoding) {
    try {
      const data = await fetchForecast(keyDecoding, false, nx, ny, base_date, base_time);
      return NextResponse.json(data);
    } catch (e) {
      console.warn("[forecast proxy] Decoding key failed:", (e as Error).message);
    }
  }

  // ② Encoding 키 재시도
  if (keyEncoding) {
    try {
      const data = await fetchForecast(keyEncoding, true, nx, ny, base_date, base_time);
      return NextResponse.json(data);
    } catch (e) {
      console.error("[forecast proxy] Encoding key also failed:", (e as Error).message);
    }
  }

  return NextResponse.json(
    { error: "API 호출 실패 - 예시 데이터를 사용합니다." },
    { status: 502 }
  );
}
