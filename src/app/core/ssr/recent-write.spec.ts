import {
    CACHE_CONTROL,
    CACHE_TAG_HEADER,
    cacheControlFor,
} from './cache-control';
import { shortenIfRecentlyWritten } from './recent-write';

describe('shortenIfRecentlyWritten', () => {
    const TODAY = cacheControlFor('today', new Date('2027-02-01T00:00:00Z'));
    let warn: jest.SpyInstance;

    beforeEach(() => {
        warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => {
        warn.mockRestore();
    });

    function headersOf(cacheControl: string, tags = 'calendar:a,calendar:b') {
        return new Headers({
            'Cache-Control': cacheControl,
            ...(tags && { [CACHE_TAG_HEADER]: tags }),
        });
    }
    function answer(body: unknown, ok = true) {
        return jest.fn(async () => ({
            ok,
            status: ok ? 200 : 401,
            json: async () => body,
        }));
    }
    async function run(headers: Headers, fetch: jest.Mock) {
        await shortenIfRecentlyWritten(headers, {
            apiUrl: 'https://api.example',
            fetch: fetch as unknown as typeof globalThis.fetch,
        });
        return headers.get('Cache-Control');
    }

    it.each([
        ['long', CACHE_CONTROL.long],
        ['today', TODAY],
    ])('書いたばかりなら %s を short にする', async (_label, value) => {
        const fetch = answer({ recentlyWritten: true });
        expect(await run(headersOf(value), fetch)).toBe(CACHE_CONTROL.short);
        expect(fetch).toHaveBeenCalledWith(
            'https://api.example/v3/calendars/recent-write?calendarIds=a,b',
            { signal: expect.any(AbortSignal) },
        );
    });

    it.each([
        ['long', CACHE_CONTROL.long],
        ['today', TODAY],
    ])('書いたばかりでなければ %s のまま', async (_label, value) => {
        const fetch = answer({ recentlyWritten: false });
        expect(await run(headersOf(value), fetch)).toBe(value);
    });

    it.each([
        ['断られた', answer({}, false)],
        ['応答の形が違う', answer({})],
        ['つながらない', jest.fn().mockRejectedValue(new Error('down'))],
    ])('聞けなければ short にする（%s）', async (_label, fetch) => {
        expect(await run(headersOf(CACHE_CONTROL.long), fetch)).toBe(
            CACHE_CONTROL.short,
        );
    });

    it.each([
        ['short', headersOf(CACHE_CONTROL.short)],
        ['no-store', headersOf(CACHE_CONTROL['no-store'])],
        ['タグが無い', headersOf(CACHE_CONTROL.long, '')],
        [
            'ダイヤのタグが無い',
            headersOf(CACHE_CONTROL.long, 'sighting-date:2027-01-01'),
        ],
    ])('%s なら聞かずにそのまま', async (_label, headers) => {
        const before = headers.get('Cache-Control');
        const fetch = answer({ recentlyWritten: true });
        expect(await run(headers, fetch)).toBe(before);
        expect(fetch).not.toHaveBeenCalled();
    });
});
