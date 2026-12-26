import { convertToParamMap, Params } from '@angular/router';
import {
    formatTrainDiagramParams,
    parseTrainDiagramParams,
    TrainDiagramDefaults,
} from './train-diagram-url.util';

const CAL = '11111111-1111-4111-8111-111111111111';
const TODAY = '2026-11-16';
const ROUTE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ROUTE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SPECIAL = '33333333-3333-4333-8333-333333333333';
const ROUTE_UNKNOWN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

/** 12:00 の今。defaultStartMinute は 11:30 の位置（04:00 起点で 450 分） */
// 時刻は日本時間で読むので、CI（UTC）でも同じ瞬間になるよう時差を付けて作る
const NOW = new Date('2026-11-16T12:00:00+09:00');
const NOW_START_MINUTE = 450;

function defaults(
    overrides: Partial<TrainDiagramDefaults> = {},
): TrainDiagramDefaults {
    return {
        today: TODAY,
        routeIds: [ROUTE_A],
        knownRouteIds: new Set([ROUTE_A, ROUTE_B]),
        now: NOW,
        ...overrides,
    };
}

function parse(params: Params, overrides?: Partial<TrainDiagramDefaults>) {
    return parseTrainDiagramParams(
        convertToParamMap(params),
        defaults(overrides),
    );
}

const full: Params = {
    calendar_id: CAL,
    route_ids: ROUTE_A,
    time: '0600',
};

describe('parseTrainDiagramParams', () => {
    describe('そろっている URL', () => {
        it('そのまま読み、書き換えない', () => {
            const { params, needsReplace } = parse({
                ...full,
                route_ids: `${ROUTE_A},${ROUTE_B}`,
                direction: 'up',
            });

            expect(needsReplace).toBe(false);
            expect(params).toMatchObject({
                notFound: false,
                calendarId: CAL,
                routeIds: [ROUTE_A, ROUTE_B],
                direction: 'up',
                startMinute: 120,
                hasMissing: false,
            });
        });

        it.each(['up', 'down', 'both'] as const)(
            'direction=%s を通す',
            (direction) => {
                expect(parse({ ...full, direction }).params.direction).toBe(
                    direction,
                );
            },
        );

        it('direction が無ければ both（書き換えない）', () => {
            const { params, needsReplace } = parse(full);

            expect(params.direction).toBe('both');
            expect(needsReplace).toBe(false);
        });

        it('空の direction は無いものとして both（不正にしない）', () => {
            const { params, needsReplace } = parse({ ...full, direction: '' });

            expect(params.notFound).toBe(false);
            expect(params.direction).toBe('both');
            expect(needsReplace).toBe(false);
        });
    });

    describe('無い値を補う（replaceUrl の対象）', () => {
        it('何も無ければ、今日の日付・既定の路線・今の時刻で読み、URL は書き換えない', () => {
            const { params, needsReplace } = parse({});

            expect(needsReplace).toBe(false);
            expect(params).toMatchObject({
                notFound: false,
                calendarId: null,
                date: TODAY,
                implicitToday: true,
                routeIds: [ROUTE_A],
                direction: 'both',
                startMinute: NOW_START_MINUTE,
                hasMissing: true,
            });
        });

        it('calendar_id と date が無ければ今日の日付で読み、ほかの値は保つ', () => {
            const { params, needsReplace } = parse({
                route_ids: ROUTE_B,
                time: '0600',
            });

            expect(needsReplace).toBe(false);
            expect(params.date).toBe(TODAY);
            expect(params.calendarId).toBeNull();
            expect(params.routeIds).toEqual([ROUTE_B]);
            expect(params.startMinute).toBe(120);
        });

        it('route_ids だけ無ければ既定の路線で補う', () => {
            const { params, needsReplace } = parse(
                { calendar_id: CAL, time: '0600' },
                { routeIds: [ROUTE_A, ROUTE_B] },
            );

            expect(needsReplace).toBe(true);
            expect(params.routeIds).toEqual([ROUTE_A, ROUTE_B]);
        });

        it('time だけ無ければ今の時刻で補う', () => {
            const { params, needsReplace } = parse({
                calendar_id: CAL,
                route_ids: ROUTE_A,
            });

            expect(needsReplace).toBe(true);
            expect(params.startMinute).toBe(NOW_START_MINUTE);
        });

        it.each(['calendar_id', 'date', 'route_ids', 'time'])(
            '空の %s は無いものとして補う',
            (key) => {
                const { params, needsReplace } = parse({ ...full, [key]: '' });

                expect(params.notFound).toBe(false);
                expect(needsReplace).toBe(true);
            },
        );

        it('calendar_id も date も無ければ今日の日付モードで、URL は書き換えない', () => {
            const { params, needsReplace } = parse({});

            expect(params.calendarId).toBeNull();
            expect(params.date).toBe(TODAY);
            expect(params.implicitToday).toBe(true);
            expect(needsReplace).toBe(false);
        });

        it('補う路線が無い（既定の路線が空）ときは書き換えない', () => {
            const { params, needsReplace } = parse(
                { calendar_id: CAL, time: '0600' },
                { routeIds: [] },
            );

            expect(params.routeIds).toEqual([]);
            expect(params.hasMissing).toBe(true);
            expect(needsReplace).toBe(false);
        });
    });

    describe('古い window=', () => {
        it('time に置き換える対象にし、window の時刻を左端にする', () => {
            const { params, needsReplace } = parse({
                calendar_id: CAL,
                route_ids: ROUTE_A,
                window: '0600-0800',
            });

            expect(needsReplace).toBe(true);
            expect(params.hasMissing).toBe(true);
            expect(params.startMinute).toBe(120);
        });

        it('time と window が両方あれば time を使う', () => {
            const { params, needsReplace } = parse({
                ...full,
                time: '0800',
                window: '0600-0800',
            });

            expect(params.startMinute).toBe(240);
            expect(needsReplace).toBe(true);
        });

        it('window を書き戻す形に載せず、direction など他の値は落とさない', () => {
            const { params } = parse({
                calendar_id: CAL,
                route_ids: ROUTE_A,
                direction: 'down',
                window: '0600-0800',
            });

            const url = formatTrainDiagramParams(params);

            expect(url).toEqual({
                calendar_id: CAL,
                route_ids: ROUTE_A,
                direction: 'down',
                time: '0600',
            });
            expect('window' in url).toBe(false);
        });
    });

    describe('不正な値（見つからない表示にして書き換えない）', () => {
        it.each([
            ['calendar_id が UUID でない', { calendar_id: 'undefined' }],
            ['route_ids に UUID でない要素', { route_ids: `${ROUTE_A},abc` }],
            ['route_ids に空の要素', { route_ids: `${ROUTE_A},` }],
            ['direction が不正', { direction: 'left' }],
            ['time が不正（形）', { time: 'abc' }],
            ['time が不正（分が 60 以上）', { time: '0660' }],
            ['time が範囲外', { time: '0300' }],
            ['window が不正', { window: 'abc' }],
        ] as const)('%s', (_name, override) => {
            const { params, needsReplace } = parse({ ...full, ...override });

            expect(params.notFound).toBe(true);
            expect(needsReplace).toBe(false);
        });

        it('不正な値は、無い値があっても補わず見つからない表示にする', () => {
            const { params, needsReplace } = parse({ direction: 'left' });

            expect(params.notFound).toBe(true);
            expect(needsReplace).toBe(false);
        });
    });

    describe('路線の一覧にある路線か', () => {
        it('一覧に無い route_id は見つからない表示にする', () => {
            const { params, needsReplace } = parse({
                ...full,
                route_ids: `${ROUTE_A},${ROUTE_UNKNOWN}`,
            });

            expect(params.notFound).toBe(true);
            expect(needsReplace).toBe(false);
        });

        it('一覧がまだ空なら、存在は調べない', () => {
            const { params } = parse(
                { ...full, route_ids: ROUTE_UNKNOWN },
                { knownRouteIds: new Set() },
            );

            expect(params.notFound).toBe(false);
            expect(params.routeIds).toEqual([ROUTE_UNKNOWN]);
        });

        it('既定の路線は一覧に無くても見つからない扱いにしない', () => {
            const { params } = parse(
                {},
                {
                    routeIds: [ROUTE_UNKNOWN],
                    knownRouteIds: new Set([ROUTE_A]),
                },
            );

            expect(params.notFound).toBe(false);
        });
    });
});

describe('parseTrainDiagramParams の date', () => {
    it('date があれば、その日の日付モードで読む', () => {
        const { params, needsReplace } = parse({
            date: '2027-03-19',
            route_ids: ROUTE_A,
            time: '0600',
        });

        expect(needsReplace).toBe(false);
        expect(params).toMatchObject({
            notFound: false,
            calendarId: null,
            date: '2027-03-19',
            implicitToday: false,
            hasMissing: false,
        });
    });

    it('calendar_id と date が両方あれば calendar_id を使う', () => {
        const { params } = parse({ ...full, date: '2027-03-19' });

        expect(params.calendarId).toBe(CAL);
        expect(params.date).toBeNull();
        expect(params.implicitToday).toBe(false);
    });

    it.each(['2027-02-30', '2027-3-19', 'today', '20270319'])(
        '不正な date（%s）は見つからない表示にして書き換えない',
        (date) => {
            const { params, needsReplace } = parse({ ...full, date });

            expect(params.notFound).toBe(true);
            expect(needsReplace).toBe(false);
        },
    );

    it('calendar_id があっても、不正な date は見つからない表示にする', () => {
        const { params } = parse({ calendar_id: CAL, date: 'abc' });

        expect(params.notFound).toBe(true);
    });

    it('date だけあって route_ids・time が無ければ補う対象にする', () => {
        const { params, needsReplace } = parse({ date: '2027-03-19' });

        expect(needsReplace).toBe(true);
        expect(params.hasMissing).toBe(true);
    });
});

describe('formatTrainDiagramParams', () => {
    it('補った値を matrix params にし、元の並びを保つ', () => {
        const { params } = parse({ direction: 'up', foo: 'bar' });

        expect(Object.keys(formatTrainDiagramParams(params))).toEqual([
            'direction',
            'foo',
            'route_ids',
            'time',
        ]);
        expect(formatTrainDiagramParams(params)).toEqual({
            direction: 'up',
            foo: 'bar',
            route_ids: ROUTE_A,
            time: '1130',
        });
    });

    it('calendar_id は書かれていたとおりに残す', () => {
        const { params } = parse({ calendar_id: CAL, foo: 'bar' });

        expect(formatTrainDiagramParams(params)).toEqual({
            foo: 'bar',
            calendar_id: CAL,
            route_ids: ROUTE_A,
            time: '1130',
        });
    });

    it('date は書かれていたとおりに残す', () => {
        const { params } = parse({ date: '2027-03-19', foo: 'bar' });

        expect(formatTrainDiagramParams(params)).toEqual({
            foo: 'bar',
            date: '2027-03-19',
            route_ids: ROUTE_A,
            time: '1130',
        });
    });

    it('空の calendar_id・date は取り除く', () => {
        const { params } = parse({ calendar_id: '', date: '' });

        expect(formatTrainDiagramParams(params)).toEqual({
            route_ids: ROUTE_A,
            time: '1130',
        });
    });

    it('route_ids はカンマ区切りにする', () => {
        const { params } = parse({}, { routeIds: [ROUTE_A, ROUTE_B] });

        expect(formatTrainDiagramParams(params)['route_ids']).toBe(
            `${ROUTE_A},${ROUTE_B}`,
        );
    });
});

describe('special_id（臨時ダイヤ）', () => {
    it('calendar_id と special_id を読み、書き換えない', () => {
        const { params, needsReplace } = parse({
            ...full,
            special_id: SPECIAL,
        });

        expect(needsReplace).toBe(false);
        expect(params).toMatchObject({
            notFound: false,
            calendarId: CAL,
            specialId: SPECIAL,
            date: null,
        });
    });

    it('special_id が無ければ null', () => {
        expect(parse(full).params.specialId).toBeNull();
    });

    it('special_id だけ（calendar_id が無い）は見つからない', () => {
        expect(
            parse({ ...full, calendar_id: '', special_id: SPECIAL }).params
                .notFound,
        ).toBe(true);
        expect(
            parse({ route_ids: ROUTE_A, time: '0600', special_id: SPECIAL })
                .params.notFound,
        ).toBe(true);
    });

    it('special_id と date が両方あれば見つからない', () => {
        expect(
            parse({ ...full, special_id: SPECIAL, date: '2027-03-19' }).params
                .notFound,
        ).toBe(true);
    });

    it('UUID でない special_id は見つからない', () => {
        expect(parse({ ...full, special_id: 'abc' }).params.notFound).toBe(
            true,
        );
    });

    it('空の special_id は取り除く対象で、定期として読む', () => {
        const { params, needsReplace } = parse({ ...full, special_id: '' });

        expect(params.specialId).toBeNull();
        expect(needsReplace).toBe(true);
        expect(formatTrainDiagramParams(params)['special_id']).toBeUndefined();
    });

    it('書き戻すとき special_id を残す', () => {
        const { params } = parse({ calendar_id: CAL, special_id: SPECIAL });

        expect(formatTrainDiagramParams(params)).toMatchObject({
            calendar_id: CAL,
            special_id: SPECIAL,
        });
    });
});

describe('trip_id（選んだ列車）', () => {
    const TRIP = '44444444-4444-4444-8444-444444444444';

    it('UUID なら読み、書き換えない', () => {
        const { params, needsReplace } = parse({ ...full, trip_id: TRIP });

        expect(params.tripIdParam).toEqual({ kind: 'ok', value: TRIP });
        expect(needsReplace).toBe(false);
        expect(params.notFound).toBe(false);
    });

    it('無ければ missing', () => {
        expect(parse(full).params.tripIdParam).toEqual({ kind: 'missing' });
    });

    it('空は missing（無しと同じ）', () => {
        const { params } = parse({ ...full, trip_id: '' });

        expect(params.tripIdParam).toEqual({ kind: 'missing' });
        expect(params.notFound).toBe(false);
    });

    it('UUID でなければ invalid だが、見つからない表示にしない', () => {
        const { params } = parse({ ...full, trip_id: 'undefined' });

        expect(params.tripIdParam).toEqual({ kind: 'invalid' });
        expect(params.notFound).toBe(false);
    });

    it('書き戻すとき、読めた trip_id を残し、読めないものは落とす', () => {
        const ok = parse({ ...full, trip_id: TRIP, window: '1800-1900' });
        expect(formatTrainDiagramParams(ok.params)['trip_id']).toBe(TRIP);

        const bad = parse({ ...full, trip_id: 'x', window: '1800-1900' });
        expect(formatTrainDiagramParams(bad.params)['trip_id']).toBeUndefined();
    });
});
