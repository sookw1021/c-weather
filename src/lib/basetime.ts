/**
 * 기상청 단기예보 base_date / base_time 산정 (KST 기준)
 * 발표 시각: 0200, 0500, 0800, 1100, 1400, 1700, 2000, 2300
 * 각 발표 후 약 10분 뒤 제공 → 안전 마진 10분 적용
 */
const SLOTS = [200, 500, 800, 1100, 1400, 1700, 2000, 2300]; // HHmm 정수

function toKST(date: Date): Date {
  // UTC + 9시간
  return new Date(date.getTime() + 9 * 60 * 60 * 1000);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function getBaseDateTime(now?: Date): {
  base_date: string;
  base_time: string;
} {
  const kst = toKST(now ?? new Date());

  const year = kst.getUTCFullYear();
  const month = kst.getUTCMonth() + 1;
  const day = kst.getUTCDate();
  const hour = kst.getUTCHours();
  const minute = kst.getUTCMinutes();

  // HHmm 정수 (현재 시각)
  const nowHHmm = hour * 100 + minute;

  // 안전 마진 10분 적용: slot+10분 이후면 사용 가능
  let selectedSlot = -1;
  for (let i = SLOTS.length - 1; i >= 0; i--) {
    const slotHHmm = SLOTS[i];
    const slotHour = Math.floor(slotHHmm / 100);
    const slotMin = slotHHmm % 100;
    const availableHHmm = slotHour * 100 + slotMin + 10;
    if (nowHHmm >= availableHHmm) {
      selectedSlot = slotHHmm;
      break;
    }
  }

  let base_date: string;
  let base_time: string;

  if (selectedSlot === -1) {
    // 새벽 02:10 이전 → 전날 2300 사용
    const prevDay = new Date(
      Date.UTC(year, month - 1, day - 1)
    );
    base_date = `${prevDay.getUTCFullYear()}${pad2(prevDay.getUTCMonth() + 1)}${pad2(prevDay.getUTCDate())}`;
    base_time = "2300";
  } else {
    base_date = `${year}${pad2(month)}${pad2(day)}`;
    const h = Math.floor(selectedSlot / 100);
    const m = selectedSlot % 100;
    base_time = `${pad2(h)}${pad2(m)}`;
  }

  return { base_date, base_time };
}
