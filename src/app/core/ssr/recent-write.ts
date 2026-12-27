import {
    CACHE_CONTROL,
    CACHE_TAG_HEADER,
    calendarCacheTag,
} from './cache-control';

/** 書いたばかりかを聞くのを待つ長さ。超えたら、書いたばかりとみて短く置く */
export const RECENT_WRITE_TIMEOUT_MS = 2000;

const CALENDAR_TAG_PREFIX = calendarCacheTag('');

/**
 * ダイヤを入力している間に描いた HTML を、CDN に 1 分しか置かない。
 * API は、入力が続いている間は最初の 1 回しか CDN を失効させないので（docs/adr/0035）、
 * 長く置くと入力の途中の画面が 1 週間残る。
 * 描き終えたあとに聞く。描いている途中に書き込みがあっても、短く置けるようにするため。
 * 聞けなかったときも短く置く
 */
export async function shortenIfRecentlyWritten(
    headers: Headers,
    options: { apiUrl: string; fetch: typeof fetch },
): Promise<void> {
    const cacheControl = headers.get('Cache-Control');
    if (
        cacheControl === null ||
        cacheControl === CACHE_CONTROL.short ||
        cacheControl === CACHE_CONTROL['no-store']
    ) {
        return;
    }
    const calendarIds = (headers.get(CACHE_TAG_HEADER) ?? '')
        .split(',')
        .filter((tag) => tag.startsWith(CALENDAR_TAG_PREFIX))
        .map((tag) => tag.slice(CALENDAR_TAG_PREFIX.length));
    if (calendarIds.length === 0) {
        return;
    }
    if (await isRecentlyWritten(calendarIds, options)) {
        headers.set('Cache-Control', CACHE_CONTROL.short);
    }
}

async function isRecentlyWritten(
    calendarIds: readonly string[],
    options: { apiUrl: string; fetch: typeof fetch },
): Promise<boolean> {
    try {
        const response = await options.fetch(
            `${options.apiUrl}/v3/calendars/recent-write?calendarIds=${calendarIds.join(',')}`,
            { signal: AbortSignal.timeout(RECENT_WRITE_TIMEOUT_MS) },
        );
        if (!response.ok) {
            console.warn(`recent-write: ${response.status}`);
            return true;
        }
        const body = (await response.json()) as { recentlyWritten?: unknown };
        return body.recentlyWritten !== false;
    } catch (error) {
        console.warn('recent-write:', error);
        return true;
    }
}
