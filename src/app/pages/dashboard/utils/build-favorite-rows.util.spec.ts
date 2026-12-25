import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { FavoriteItem } from 'src/app/global-states/favorites.state';
import { buildFavoriteRows } from './build-favorite-rows.util';

type Cs = Record<string, OperationSightingTimeCrossSectionDto>;
/** items をそのまま取った結果として渡す */
const build = (items: FavoriteItem[], byFormation: Cs, byOperation: Cs) =>
    buildFavoriteRows(items, { items, byFormation, byOperation });

/** 日本時間の 2026-12-<day> hh:mm（4 時区切りは日本時間で決まり、端末の時刻帯に頼らない） */
const local = (day: number, hh: number, mm: number): string =>
    new Date(
        `2026-12-${String(day).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+09:00`,
    ).toISOString();

const cs = (
    p: Partial<OperationSightingTimeCrossSectionDto> & {
        operationNumber?: string;
        formationNumber?: string;
        sightingTime?: string;
    },
): OperationSightingTimeCrossSectionDto => ({
    latestSighting: p.sightingTime
        ? ({ sightingTime: p.sightingTime } as never)
        : null,
    expectedSighting:
        p.operationNumber || p.formationNumber
            ? {
                  operation: p.operationNumber
                      ? { operationNumber: p.operationNumber }
                      : null,
                  formation: p.formationNumber
                      ? { formationNumber: p.formationNumber }
                      : null,
              }
            : null,
    sightedAsOperation: p.sightedAsOperation ?? null,
});

describe('buildFavoriteRows', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2026-12-25T12:00:00+09:00'));
    });
    afterEach(() => jest.useRealTimers());

    it('編成には今日の運番、今日の目撃なら時刻を付け、「?」は付けない', () => {
        const [row] = build(
            [{ kind: 'formation', number: '10707' }],
            {
                '10707': cs({
                    operationNumber: '54K',
                    sightingTime: local(25, 7, 12),
                }),
            },
            {},
        );
        expect(row).toEqual({
            kind: 'formation',
            number: '10707',
            counterpart: '54K',
            inferred: false,
            sightedAt: '07:12',
            pending: false,
            link: ['/timetable', 'formation', { formation_number: '10707' }],
        });
    });

    it('運番には今日の編成番号を出し、運用別時刻表へ移る', () => {
        const [row] = build(
            [{ kind: 'operation', number: '16K' }],
            {},
            {
                '16K': cs({
                    formationNumber: '11002',
                    sightingTime: local(25, 9, 5),
                }),
            },
        );
        expect(row.counterpart).toBe('11002');
        expect(row.link).toEqual([
            '/timetable',
            'operation',
            { operation_number: '16K' },
        ]);
    });

    it('最後の目撃が昨日なら「?」を付け、時刻は出さない', () => {
        const [row] = build(
            [{ kind: 'formation', number: '20101' }],
            {
                '20101': cs({
                    operationNumber: '71K',
                    sightingTime: local(24, 22, 0),
                }),
            },
            {},
        );
        expect(row.inferred).toBe(true);
        expect(row.sightedAt).toBeNull();
    });

    it('4 時より前の目撃は前の日に数える', () => {
        const [row] = build(
            [{ kind: 'formation', number: '20101' }],
            {
                '20101': cs({
                    operationNumber: '71K',
                    sightingTime: local(25, 3, 30),
                }),
            },
            {},
        );
        expect(row.inferred).toBe(true);
    });

    it('つながりから引き継いだ目撃（sightedAsOperation）は、今日でも「?」', () => {
        const [row] = build(
            [{ kind: 'formation', number: '10707' }],
            {
                '10707': cs({
                    operationNumber: '55K',
                    sightingTime: local(25, 7, 12),
                    sightedAsOperation: {
                        operationId: 'o',
                        operationNumber: '54K',
                    },
                }),
            },
            {},
        );
        expect(row.inferred).toBe(true);
        // 時刻は 54K として見たものでなく、元の運番の目撃なので添えない
        expect(row.sightedAt).toBeNull();
    });

    it('目撃が無く見込みだけなら「?」', () => {
        const [row] = build(
            [{ kind: 'formation', number: '10707' }],
            { '10707': cs({ operationNumber: '54K' }) },
            {},
        );
        expect(row.counterpart).toBe('54K');
        expect(row.inferred).toBe(true);
    });

    it('結果にその番号が無い、または見込みが無ければ counterpart は null', () => {
        const rows = build(
            [
                { kind: 'formation', number: '12101' },
                { kind: 'operation', number: '99' },
            ],
            {},
            { '99': cs({ sightingTime: local(25, 7, 0) }) },
        );
        expect(rows.map((r) => [r.counterpart, r.inferred])).toEqual([
            [null, false],
            [null, false],
        ]);
    });

    it('並びは items の順', () => {
        const rows = build(
            [
                { kind: 'operation', number: '16K' },
                { kind: 'formation', number: '10707' },
            ],
            {},
            {},
        );
        expect(rows.map((r) => r.number)).toEqual(['16K', '10707']);
    });

    it('まだ取れていない番号は pending にする（取った items に無い・まだ 1 度も取っていない）', () => {
        const items: FavoriteItem[] = [
            { kind: 'formation', number: '10707' },
            { kind: 'operation', number: '16K' },
        ];
        const fetchedOnlyFormation = buildFavoriteRows(items, {
            items: [items[0]],
            byFormation: { '10707': cs({ operationNumber: '54K' }) },
            byOperation: {},
        });
        expect(fetchedOnlyFormation.map((r) => r.pending)).toEqual([
            false,
            true,
        ]);
        expect(fetchedOnlyFormation[1].counterpart).toBeNull();

        expect(buildFavoriteRows(items, null).map((r) => r.pending)).toEqual([
            true,
            true,
        ]);
    });

    it('取った後に外したものは行に出さない（行は items から組む）', () => {
        const rows = buildFavoriteRows([{ kind: 'operation', number: '16K' }], {
            items: [
                { kind: 'formation', number: '10707' },
                { kind: 'operation', number: '16K' },
            ],
            byFormation: { '10707': cs({ operationNumber: '54K' }) },
            byOperation: {},
        });
        expect(rows.map((r) => r.number)).toEqual(['16K']);
    });
});
