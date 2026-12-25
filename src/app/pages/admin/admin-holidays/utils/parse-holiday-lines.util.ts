export interface HolidayLine {
    date: string;
    memo: string | null;
}

export interface ParsedHolidayLines {
    entries: HolidayLine[];
    duplicates: string[];
    invalidLines: string[];
}

const SLASH_DATE = /^(\d{4})\/(\d{1,2})\/(\d{1,2})/;
const HYPHEN_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

function toDateKey(y: number, m: number, d: number): string | null {
    const probe = new Date(Date.UTC(y, m - 1, d));
    if (
        probe.getUTCFullYear() !== y ||
        probe.getUTCMonth() !== m - 1 ||
        probe.getUTCDate() !== d
    ) {
        return null;
    }
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * 貼り付けた祝日の一覧を読む。1 行 1 日で、頭が YYYY/M/D か YYYY-MM-DD、
 * そのあとの区切り（カンマ・タブ・空白）の後ろを祝日名にする。内閣府の CSV の行をそのまま読める。
 */
export function parseHolidayLines(input: string): ParsedHolidayLines {
    const byDate = new Map<string, HolidayLine>();
    const duplicates = new Set<string>();
    const invalidLines: string[] = [];

    for (const raw of input.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        const match = SLASH_DATE.exec(line) ?? HYPHEN_DATE.exec(line);
        if (!match) {
            invalidLines.push(line);
            continue;
        }
        const rest = line.slice(match[0].length);
        if (rest !== '' && !/^[,\t ]/.test(rest)) {
            invalidLines.push(line);
            continue;
        }
        const date = toDateKey(
            Number(match[1]),
            Number(match[2]),
            Number(match[3]),
        );
        if (!date) {
            invalidLines.push(line);
            continue;
        }
        if (byDate.has(date)) {
            duplicates.add(date);
            continue;
        }
        const memo = rest.replace(/^[,\t ]+/, '').trim();
        byDate.set(date, { date, memo: memo || null });
    }

    return {
        entries: [...byDate.values()].sort((a, b) =>
            a.date.localeCompare(b.date),
        ),
        duplicates: [...duplicates].sort(),
        invalidLines,
    };
}
