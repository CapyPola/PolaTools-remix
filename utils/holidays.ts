export type HolidayCategory = 'statutory' | 'traditional' | 'international';

export interface HolidayInfo {
  name: string;        // Full readable name (e.g. '圣诞节', '春节', '母亲节')
  shortName: string;   // Compact label for tight monthly cells (2-3 chars)
  category: HolidayCategory;
  isStatutoryHolidayRange: boolean; // True for official China statutory holiday days-off (for circle marking)
  isCommemorative?: boolean;        // True for commemorative/observance days rather than festivals
}

export interface HolidayFilterOptions {
  statutory?: boolean;
  traditional?: boolean;
  international?: boolean;
}

const toIso = (year: number, month: number, day: number) =>
  `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

// Official China statutory holiday days-off ranges (2024–2027)
const STATUTORY_RANGES: Array<[string, string, string]> = [
  // 2024
  ['2024-01-01', '2024-01-01', '元旦'],
  ['2024-02-10', '2024-02-17', '春节'],
  ['2024-04-04', '2024-04-06', '清明'],
  ['2024-05-01', '2024-05-05', '劳动节'],
  ['2024-06-10', '2024-06-10', '端午'],
  ['2024-09-15', '2024-09-17', '中秋'],
  ['2024-10-01', '2024-10-07', '国庆'],
  // 2025
  ['2025-01-01', '2025-01-01', '元旦'],
  ['2025-01-28', '2025-02-04', '春节'],
  ['2025-04-04', '2025-04-06', '清明'],
  ['2025-05-01', '2025-05-05', '劳动节'],
  ['2025-05-31', '2025-06-02', '端午'],
  ['2025-10-01', '2025-10-08', '国庆中秋'],
  // 2026
  ['2026-01-01', '2026-01-03', '元旦'],
  ['2026-02-15', '2026-02-23', '春节'],
  ['2026-04-04', '2026-04-06', '清明'],
  ['2026-05-01', '2026-05-05', '劳动节'],
  ['2026-06-19', '2026-06-21', '端午'],
  ['2026-09-25', '2026-09-27', '中秋'],
  ['2026-10-01', '2026-10-07', '国庆'],
  // 2027（国务院办公厅国办发明电〔2026〕10号）
  ['2027-01-01', '2027-01-03', '元旦'],
  ['2027-02-05', '2027-02-13', '春节'],
  ['2027-04-03', '2027-04-05', '清明'],
  ['2027-05-01', '2027-05-05', '劳动节'],
  ['2027-06-09', '2027-06-09', '端午'],
  ['2027-09-15', '2027-09-15', '中秋'],
  ['2027-10-01', '2027-10-07', '国庆'],
];

// Standard 1900–2100 Chinese Lunar Calendar bit-packed table (Purple Mountain Observatory / GB/T 33661-2017)
// Avoids browser ICU timezone shifts and New Moon boundary bugs (e.g. 2027-02-06 23:56 CST, 2030-02-03).
const LUNAR_INFO = [
  0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
  0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
  0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
  0x06566,0x0d4a0,0x0ea50,0x16a95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
  0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
  0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
  0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
  0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
  0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
  0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x05ac0,0x0ab60,0x096d5,0x092e0,
  0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
  0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
  0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
  0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
  0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
  0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
  0x092e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
  0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
  0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
  0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
  0x0d520,
];

const getLeapMonth = (y: number): number => LUNAR_INFO[y - 1900] & 0xf;
const getLeapDays = (y: number): number =>
  getLeapMonth(y) ? ((LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29) : 0;
const getLunarMonthDays = (y: number, m: number): number =>
  (LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29;
const getLunarYearDays = (y: number): number => {
  let sum = 348;
  for (let i = 0x8000; i > 0x8; i >>= 1) {
    sum += (LUNAR_INFO[y - 1900] & i) ? 1 : 0;
  }
  return sum + getLeapDays(y);
};

// Cache lunar lookups so canvas re-renders stay instant
const lunarCache = new Map<string, { month: number; day: number; isLeap: boolean } | null>();

export function getLunarMonthDay(
  year: number,
  month: number,
  day: number
): { month: number; day: number; isLeap: boolean } | null {
  const key = `${year}-${month}-${day}`;
  if (lunarCache.has(key)) return lunarCache.get(key)!;
  let result: { month: number; day: number; isLeap: boolean } | null = null;

  if (year >= 1900 && year <= 2100) {
    let offset = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(1900, 0, 31)) / 86400000);
    if (offset >= 0) {
      let i = 1900;
      let temp = 0;
      for (; i < 2101 && offset > 0; i++) {
        temp = getLunarYearDays(i);
        offset -= temp;
      }
      if (offset < 0) {
        offset += temp;
        i--;
      }
      if (i >= 1900 && i <= 2100) {
        const lunarYear = i;
        const leap = getLeapMonth(lunarYear);
        let isLeap = false;
        let lm = 1;
        for (; lm < 13 && offset > 0; lm++) {
          if (leap > 0 && lm === leap + 1 && !isLeap) {
            --lm;
            isLeap = true;
            temp = getLeapDays(lunarYear);
          } else {
            temp = getLunarMonthDays(lunarYear, lm);
          }
          if (isLeap && lm === leap + 1) isLeap = false;
          offset -= temp;
        }
        if (offset === 0 && leap > 0 && lm === leap + 1) {
          if (isLeap) isLeap = false;
          else {
            isLeap = true;
            --lm;
          }
        }
        if (offset < 0) {
          offset += temp;
          --lm;
        }
        result = { month: lm, day: offset + 1, isLeap };
      }
    }
  } else {
    try {
      const dt = new Date(Date.UTC(year, month - 1, day, 4, 0, 0));
      const parts = new Intl.DateTimeFormat('en-u-ca-chinese', {
        timeZone: 'Asia/Shanghai',
        month: 'numeric',
        day: 'numeric',
      }).formatToParts(dt);
      const mStr = parts.find(p => p.type === 'month')?.value || '';
      const dStr = parts.find(p => p.type === 'day')?.value || '';
      const isLeap = /bis|leap|闰/i.test(mStr);
      const m = parseInt(mStr.replace(/\D/g, ''), 10);
      const d = parseInt(dStr.replace(/\D/g, ''), 10);
      if (!Number.isNaN(m) && !Number.isNaN(d)) {
        result = { month: m, day: d, isLeap };
      }
    } catch {
      result = null;
    }
  }

  lunarCache.set(key, result);
  return result;
}

// Check if (year, month, day) is the exact Qingming solar term (approx formula valid 2000–2099)
function getQingmingDay(year: number): number {
  const y2 = year % 100;
  return Math.floor(y2 * 0.2422 + 4.81) - Math.floor(y2 / 4);
}

// Check if (year, month, day) is the exact Dongzhi (Winter Solstice) solar term (valid 2000–2099)
function getDongzhiDay(year: number): number {
  const y2 = year % 100;
  return Math.floor(y2 * 0.2422 + 21.94) - Math.floor(y2 / 4);
}

// Nth weekday of a month (weekday: 0=Sun..6=Sat, nth: 1-based)
function isNthWeekdayOfMonth(year: number, month: number, day: number, weekday: number, nth: number): boolean {
  const dt = new Date(year, month - 1, day);
  if (dt.getDay() !== weekday) return false;
  return Math.ceil(day / 7) === nth;
}

export function getStatutoryHolidayRangeName(year: number, month: number, day: number): string | null {
  const iso = toIso(year, month, day);
  for (const [start, end, name] of STATUTORY_RANGES) {
    if (iso >= start && iso <= end) return name;
  }
  if (year >= 2024 && year <= 2027) return null;

  // Dynamic fallback for years outside 2024–2027
  if (month === 1 && day === 1) return '元旦';
  if (month === 5 && day === 1) return '劳动节';
  if (month === 10 && day >= 1 && day <= 3) return '国庆';
  if (month === 4 && day === getQingmingDay(year)) return '清明';

  const lunar = getLunarMonthDay(year, month, day);
  if (lunar && !lunar.isLeap) {
    if (lunar.month === 1 && lunar.day >= 1 && lunar.day <= 3) return '春节';
    if (lunar.month === 5 && lunar.day === 5) return '端午';
    if (lunar.month === 8 && lunar.day === 15) return '中秋';
  }
  const nextDt = new Date(Date.UTC(year, month - 1, day + 1));
  const nextLunar = getLunarMonthDay(nextDt.getUTCFullYear(), nextDt.getUTCMonth() + 1, nextDt.getUTCDate());
  if (nextLunar && !nextLunar.isLeap && nextLunar.month === 1 && nextLunar.day === 1) return '除夕';
  return null;
}

// Fixed solar statutory festival days (always labeled regardless of holiday-range length)
const SOLAR_STATUTORY_DAYS: Record<string, [string, string]> = {
  '1-1': ['元旦', '元旦'],
  '5-1': ['劳动节', '劳动'],
  '10-1': ['国庆节', '国庆'],
};

// Common fixed Chinese commemorative & international calendar days: [name, shortName, isCommemorative?]
const SOLAR_INTERNATIONAL_DAYS: Record<string, [string, string, boolean?]> = {
  '2-14': ['情人节', '情人节'],
  '3-8': ['妇女节', '妇女节'],
  '3-12': ['植树节', '植树节'],
  '3-14': ['白色情人节', '白情人'],
  '3-15': ['消费者日', '消费日', true],
  '4-1': ['愚人节', '愚人节'],
  '4-22': ['世界地球日', '地球日', true],
  '5-4': ['青年节', '青年节'],
  '5-12': ['护士节', '护士节'],
  '6-1': ['儿童节', '儿童节'],
  '7-1': ['建党节', '建党节'],
  '8-1': ['建军节', '建军节'],
  '9-10': ['教师节', '教师节'],
  '10-31': ['万圣夜', '万圣夜'],
  '11-1': ['万圣节', '万圣节'],
  '11-8': ['记者节', '记者节'],
  '11-11': ['光棍节', '双十一'],
  '12-4': ['宪法日', '宪法日', true],
  '12-13': ['国家公祭日', '公祭日', true],
  '12-24': ['平安夜', '平安夜'],
  '12-25': ['圣诞节', '圣诞节'],
};

// Traditional Chinese lunar festivals
const LUNAR_FESTIVALS: Record<string, { name: string; shortName: string; category: HolidayCategory }> = {
  '1-1': { name: '春节', shortName: '春节', category: 'statutory' },
  '1-15': { name: '元宵节', shortName: '元宵', category: 'traditional' },
  '2-2': { name: '龙抬头', shortName: '龙抬头', category: 'traditional' },
  '5-5': { name: '端午节', shortName: '端午', category: 'statutory' },
  '7-7': { name: '七夕节', shortName: '七夕', category: 'traditional' },
  '7-15': { name: '中元节', shortName: '中元', category: 'traditional' },
  '8-15': { name: '中秋节', shortName: '中秋', category: 'statutory' },
  '9-9': { name: '重阳节', shortName: '重阳', category: 'traditional' },
  '10-1': { name: '寒衣节', shortName: '寒衣', category: 'traditional' },
  '10-15': { name: '下元节', shortName: '下元', category: 'traditional' },
  '12-8': { name: '腊八节', shortName: '腊八', category: 'traditional' },
  '12-23': { name: '小年', shortName: '小年', category: 'traditional' },
};

/**
 * Returns the primary holiday/special-date label for a given Gregorian date,
 * prioritized cleanly: Statutory festivals > Traditional festivals > International & commemorative days.
 */
export function getDateHolidayLabel(
  year: number,
  month: number,
  day: number,
  filters: HolidayFilterOptions = {}
): HolidayInfo | null {
  const incStat = filters.statutory !== false;
  const incTrad = filters.traditional !== false;
  const incIntl = filters.international !== false;

  const isStatRange = Boolean(getStatutoryHolidayRangeName(year, month, day));
  const solarKey = `${month}-${day}`;
  const lunar = getLunarMonthDay(year, month, day);
  const nextDt = new Date(Date.UTC(year, month - 1, day + 1));
  const nextLunar = getLunarMonthDay(nextDt.getUTCFullYear(), nextDt.getUTCMonth() + 1, nextDt.getUTCDate());
  const isEve = Boolean(nextLunar && !nextLunar.isLeap && nextLunar.month === 1 && nextLunar.day === 1);
  const isQingming = month === 4 && day === getQingmingDay(year);
  const isDongzhi = month === 12 && day === getDongzhiDay(year);

  // 1. Statutory festival exact days (highest priority)
  if (incStat) {
    if (isEve) {
      return { name: '除夕', shortName: '除夕', category: 'statutory', isStatutoryHolidayRange: isStatRange };
    }
    if (lunar && !lunar.isLeap && `${lunar.month}-${lunar.day}` === '8-15' && month === 10 && day === 1) {
      return { name: '国庆中秋', shortName: '国庆', category: 'statutory', isStatutoryHolidayRange: true };
    }
    if (SOLAR_STATUTORY_DAYS[solarKey]) {
      const [name, shortName] = SOLAR_STATUTORY_DAYS[solarKey];
      return { name, shortName, category: 'statutory', isStatutoryHolidayRange: true };
    }
    if (isQingming) {
      return { name: '清明节', shortName: '清明', category: 'statutory', isStatutoryHolidayRange: true };
    }
    if (lunar && !lunar.isLeap) {
      const lf = LUNAR_FESTIVALS[`${lunar.month}-${lunar.day}`];
      if (lf && lf.category === 'statutory') {
        return { name: lf.name, shortName: lf.shortName, category: 'statutory', isStatutoryHolidayRange: true };
      }
    }
  }

  // 2. Traditional Chinese lunar & solar-term festivals
  if (incTrad) {
    if (isDongzhi) {
      return { name: '冬至', shortName: '冬至', category: 'traditional', isStatutoryHolidayRange: isStatRange };
    }
    if (lunar && !lunar.isLeap) {
      const lf = LUNAR_FESTIVALS[`${lunar.month}-${lunar.day}`];
      if (lf && lf.category === 'traditional') {
        return { name: lf.name, shortName: lf.shortName, category: 'traditional', isStatutoryHolidayRange: isStatRange };
      }
    }
  }

  // 3. International & common Chinese commemorative dates (including floating holidays)
  if (incIntl) {
    if (month === 5 && isNthWeekdayOfMonth(year, month, day, 0, 2)) {
      return { name: '母亲节', shortName: '母亲节', category: 'international', isStatutoryHolidayRange: isStatRange };
    }
    if (month === 6 && isNthWeekdayOfMonth(year, month, day, 0, 3)) {
      return { name: '父亲节', shortName: '父亲节', category: 'international', isStatutoryHolidayRange: isStatRange };
    }
    if (month === 11 && isNthWeekdayOfMonth(year, month, day, 4, 4)) {
      return { name: '感恩节', shortName: '感恩节', category: 'international', isStatutoryHolidayRange: isStatRange };
    }
    if (SOLAR_INTERNATIONAL_DAYS[solarKey]) {
      const [name, shortName, isCommemorative] = SOLAR_INTERNATIONAL_DAYS[solarKey];
      return {
        name,
        shortName,
        category: 'international',
        isStatutoryHolidayRange: isStatRange,
        isCommemorative: Boolean(isCommemorative),
      };
    }
  }

  return null;
}

const LUNAR_MONTH_NAMES = [
  '', '正月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '冬月', '腊月',
];

const LUNAR_DAY_NAMES = [
  '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

export interface LunarLabelInfo {
  full: string;           // e.g. '腊月初八', '正月初一', '闰六月初二'
  short: string;          // e.g. '正月', '初二', '十五', '廿三' (for monthly grids)
  isFirstOfMonth: boolean;
}

const lunarLabelCache = new Map<string, LunarLabelInfo | null>();

export function getLunarDateLabel(year: number, month: number, day: number): LunarLabelInfo | null {
  const key = `${year}-${month}-${day}`;
  if (lunarLabelCache.has(key)) return lunarLabelCache.get(key)!;
  let result: LunarLabelInfo | null = null;
  const lunar = getLunarMonthDay(year, month, day);
  if (lunar && lunar.month >= 1 && lunar.month <= 12 && lunar.day >= 1 && lunar.day <= 30) {
    const mName = `${lunar.isLeap ? '闰' : ''}${LUNAR_MONTH_NAMES[lunar.month]}`;
    const dName = LUNAR_DAY_NAMES[lunar.day];
    const isFirstOfMonth = lunar.day === 1;
    result = {
      full: `${mName}${dName}`,
      short: isFirstOfMonth ? mName : dName,
      isFirstOfMonth,
    };
  }
  lunarLabelCache.set(key, result);
  return result;
}

export interface DateSubLabel {
  text: string;
  shortText: string;
  kind: 'holiday' | 'lunar';
  holiday?: HolidayInfo;
  isFirstOfLunarMonth?: boolean;
}

/**
 * Resolves the label rendered beneath a calendar date number.
 * When both holiday labels and lunar dates are enabled, any matching holiday/special date
 * takes priority and overrides that day's lunar date.
 */
export function getDateSubLabel(
  year: number,
  month: number,
  day: number,
  options: {
    showHolidayLabels: boolean;
    showLunarDates: boolean;
    holidayFilters?: HolidayFilterOptions;
    excludedHolidayLabelDates?: string[];
  }
): DateSubLabel | null {
  const iso = toIso(year, month, day);
  const isLabelExcluded = Boolean(options.excludedHolidayLabelDates?.includes(iso));
  if (options.showHolidayLabels && !isLabelExcluded) {
    const holiday = getDateHolidayLabel(year, month, day, options.holidayFilters);
    if (holiday) {
      return {
        text: holiday.name,
        shortText: holiday.shortName,
        kind: 'holiday',
        holiday,
      };
    }
  }
  if (options.showLunarDates) {
    const lunar = getLunarDateLabel(year, month, day);
    if (lunar) {
      return {
        text: lunar.full,
        shortText: lunar.short,
        kind: 'lunar',
        isFirstOfLunarMonth: lunar.isFirstOfMonth,
      };
    }
  }
  return null;
}

