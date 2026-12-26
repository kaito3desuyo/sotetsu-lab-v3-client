import { TimeDetailsDto } from 'src/app/libs/trip/usecase/dtos/time-details.dto';
import { TripDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { buildTimeDiffRows, tripAttributeDiffs } from './time-diff.util';

function time(
    stationId: string,
    seq: number,
    over: Partial<TimeDetailsDto> = {},
): TimeDetailsDto {
    return {
        timeId: `t-${stationId}-${seq}`,
        tripId: 'trip',
        stationId,
        stopId: 'stop-1',
        stopSequence: seq,
        pickupType: 0,
        dropoffType: 0,
        arrivalDays: 1,
        arrivalTime: '05:00:00',
        departureDays: 1,
        departureTime: '05:01:00',
        ...over,
    };
}

describe('buildTimeDiffRows', () => {
    it.each<[string, Partial<TimeDetailsDto>, string[]]>([
        ['着の日', { arrivalDays: 2 }, ['時刻']],
        ['着の時刻', { arrivalTime: '05:05:00' }, ['時刻']],
        ['発の日', { departureDays: 2 }, ['時刻']],
        ['発の時刻', { departureTime: '05:06:00' }, ['時刻']],
        ['秒', { departureTime: '05:01:30' }, ['時刻']],
        ['stopId', { stopId: 'stop-2' }, ['番線']],
        ['stopId が無くなる', { stopId: undefined }, ['番線']],
        ['乗車の扱い', { pickupType: 1 }, ['乗降']],
        ['降車の扱い', { dropoffType: 1 }, ['乗降']],
    ])('%s だけが違う駅の違いの名前は %j', (_label, over, names) => {
        const rows = buildTimeDiffRows([time('A', 1)], [time('A', 1, over)]);

        expect(rows[0]).toMatchObject({ differs: true, names });
    });

    it('違いの名前は「時刻」「番線」「乗降」「停車順」の順に並ぶ', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('B', 2), time('C', 3)],
            [
                time('A', 1),
                time('C', 2, {
                    arrivalTime: '05:09:00',
                    stopId: 'stop-2',
                    pickupType: 1,
                }),
                time('B', 3),
            ],
        );

        expect(rows.find((r) => r.stationId === 'C')?.names).toEqual([
            '時刻',
            '番線',
            '乗降',
            '停車順',
        ]);
    });

    it('停車順だけが違う駅の名前は「停車順」だけ。同じ駅は名前を持たず differs も false', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('B', 2), time('C', 3)],
            [time('A', 1), time('C', 2), time('B', 3)],
        );

        expect(rows.map((r) => [r.stationId, r.differs, r.names])).toEqual([
            ['A', false, []],
            ['B', false, []],
            ['C', true, ['停車順']],
        ]);
    });

    it('片方にしか無い駅は differs が true で、名前は「駅」', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('B', 2)],
            [time('A', 1), time('X', 2), time('B', 3)],
        );

        expect(rows.map((r) => [r.stationId, r.differs, r.names])).toEqual([
            ['A', false, []],
            ['X', true, ['駅']],
            ['B', false, []],
        ]);
    });

    it('前にしか無い駅も、名前は「駅」', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('B', 2), time('C', 3)],
            [time('A', 1), time('C', 2)],
        );

        expect(rows.map((r) => [r.stationId, r.differs, r.names])).toEqual([
            ['A', false, []],
            ['B', true, ['駅']],
            ['C', false, []],
        ]);
    });

    it('同じ内容なら differs は false', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('B', 2)],
            [time('A', 1), time('B', 2)],
        );
        expect(rows.map((r) => [r.stationId, r.differs])).toEqual([
            ['A', false],
            ['B', false],
        ]);
    });

    it('停車順に並べ直してから比べる', () => {
        const rows = buildTimeDiffRows(
            [time('B', 2), time('A', 1)],
            [time('A', 1), time('B', 2)],
        );
        expect(rows.map((r) => r.stationId)).toEqual(['A', 'B']);
        expect(rows.every((r) => !r.differs)).toBe(true);
    });

    it.each([
        ['到着の日数', { arrivalDays: 2 }],
        ['到着の時刻', { arrivalTime: '05:00:30' }],
        ['出発の日数', { departureDays: 2 }],
        ['出発の時刻', { departureTime: '05:02:00' }],
        ['stopId', { stopId: 'stop-2' }],
        ['pickupType', { pickupType: 1 }],
        ['dropoffType', { dropoffType: 1 }],
    ] as [string, Partial<TimeDetailsDto>][])(
        '%s が違えば differs',
        (_name, over) => {
            const rows = buildTimeDiffRows(
                [time('A', 1)],
                [time('A', 1, over)],
            );
            expect(rows[0].differs).toBe(true);
        },
    );

    it('stopId の undefined と null は同じ', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1, { stopId: undefined })],
            [time('A', 1, { stopId: null as unknown as undefined })],
        );
        expect(rows[0].differs).toBe(false);
    });

    it('前にだけある駅は current が null で differs', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('B', 2)],
            [time('A', 1)],
        );
        expect(rows[1]).toMatchObject({
            stationId: 'B',
            current: null,
            differs: true,
        });
    });

    it('新しい側にだけある駅は、新しい側で 1 つ前に停まる駅の直後に入る', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('C', 2)],
            [time('A', 1), time('X', 2), time('Y', 3), time('C', 4)],
        );
        expect(rows.map((r) => r.stationId)).toEqual(['A', 'X', 'Y', 'C']);
        expect(rows[1]).toMatchObject({ previous: null, differs: true });
        expect(rows[2].previous).toBeNull();
    });

    it('先頭より前にだけある新しい駅は最初に来る', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1)],
            [time('X', 1), time('Z', 2), time('A', 3)],
        );
        expect(rows.map((r) => r.stationId)).toEqual(['X', 'Z', 'A']);
    });

    it('同じ駅が 2 回出たら出た順に対応させる', () => {
        const rows = buildTimeDiffRows(
            [
                time('A', 1),
                time('B', 2),
                time('A', 3, { arrivalTime: '06:00:00' }),
            ],
            [
                time('A', 1),
                time('B', 2),
                time('A', 3, { arrivalTime: '06:30:00' }),
            ],
        );
        expect(rows.map((r) => r.differs)).toEqual([false, false, true]);
        expect(rows[2].previous?.arrivalTime).toBe('06:00:00');
        expect(rows[2].current?.arrivalTime).toBe('06:30:00');
    });

    it('停車順だけが違えば、順が入れ替わった駅に印が付く', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('B', 2), time('C', 3)],
            [time('A', 1), time('C', 2), time('B', 3)],
        );
        expect(rows.map((r) => r.stationId)).toEqual(['A', 'B', 'C']);
        expect(rows.map((r) => r.differs)).toEqual([false, false, true]);
    });

    it('順が違う組に新しい側だけの駅が混ざっても、その直前の駅の直後に入る', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('B', 2), time('C', 3)],
            [time('A', 1), time('X', 2), time('C', 3), time('B', 4)],
        );
        expect(rows.map((r) => r.stationId)).toEqual(['A', 'X', 'B', 'C']);
        expect(rows.map((r) => r.differs)).toEqual([false, true, false, true]);
    });

    it('順が同じで途中の駅が抜けても、後ろの駅には印が付かない', () => {
        const rows = buildTimeDiffRows(
            [time('A', 1), time('B', 2), time('C', 3)],
            [time('A', 1), time('C', 2)],
        );
        expect(rows.map((r) => r.differs)).toEqual([false, true, false]);
    });

    it('入力を書き換えない', () => {
        const prev = [time('B', 2), time('A', 1)];
        buildTimeDiffRows(prev, [time('A', 1)]);
        expect(prev.map((t) => t.stationId)).toEqual(['B', 'A']);
    });
});

describe('tripAttributeDiffs', () => {
    const base = {
        tripClassId: 'c1',
        depotIn: false,
        depotOut: false,
    } as TripDetailsDto;

    it('違うものの名前だけを種別・入庫・出庫の順で返す', () => {
        expect(tripAttributeDiffs(base, { ...base })).toEqual([]);
        expect(
            tripAttributeDiffs(base, {
                ...base,
                depotOut: true,
                tripClassId: 'c2',
            }),
        ).toEqual(['種別', '出庫']);
        expect(tripAttributeDiffs(base, { ...base, depotIn: true })).toEqual([
            '入庫',
        ]);
    });
});
