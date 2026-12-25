import {
    FormationDetailsDto,
    VehicleFormationDto,
    VehicleModificationDto,
} from 'src/app/libs/formation/usecase/dtos/formation-details.dto';
import { LIVERIES } from 'src/app/pages/records/shared/livery';
import {
    EditRow,
    expandToRecords,
    isDirty,
    liveryCandidates,
    selectPeriodRow,
    toEditCars,
    toEditRows,
} from './modification-edit.util';

const formation = (
    formationId: string,
    startDate: string | null,
    endDate: string | null,
    vehicleFormations?: VehicleFormationDto[],
): FormationDetailsDto =>
    ({
        formationId,
        vehicleType: '10000',
        startDate,
        endDate,
        vehicleFormations,
    }) as FormationDetailsDto;

const car = (
    carNumber: number,
    vehicleNumber: string | null,
    modifications: VehicleModificationDto[] = [],
): VehicleFormationDto => ({
    carNumber,
    vehicleId: `id-${carNumber}`,
    vehicle: vehicleNumber ? { vehicleNumber, modifications } : undefined,
});

const livery = (modifiedOn: string | null, value: string) => ({
    modifiedOn,
    kind: 'livery',
    value,
    description: null,
});

const omitKey = (row: EditRow): Omit<EditRow, 'key'> => {
    const copy: Partial<EditRow> = { ...row };
    delete copy.key;
    return copy as Omit<EditRow, 'key'>;
};

describe('selectPeriodRow', () => {
    const rows = [
        formation('a', null, '2010-12-31'),
        formation('b', '2011-01-01', '2020-12-31'),
        formation('c', '2021-01-01', null),
    ];

    it('formationId 指定でその行を返す', () => {
        expect(selectPeriodRow(rows, 'b', '2026-12-03')?.formationId).toBe('b');
    });
    it('行に無い formationId は null', () => {
        expect(selectPeriodRow(rows, 'x', '2026-12-03')).toBeNull();
    });
    it('指定無しなら今日を含む行', () => {
        expect(selectPeriodRow(rows, null, '2015-05-05')?.formationId).toBe(
            'b',
        );
        expect(selectPeriodRow(rows, null, '2026-12-03')?.formationId).toBe(
            'c',
        );
        expect(selectPeriodRow(rows, null, '2005-01-01')?.formationId).toBe(
            'a',
        );
    });
    it('今日を含む行が無ければ startDate が最も新しい行', () => {
        const closed = [
            formation('a', null, '2010-12-31'),
            formation('b', '2011-01-01', '2020-12-31'),
        ];
        expect(selectPeriodRow(closed, null, '2026-12-03')?.formationId).toBe(
            'b',
        );
    });
    it('null の startDate は最も古い扱い', () => {
        const closed = [
            formation('a', null, '2010-12-31'),
            formation('b', '2011-01-01', '2020-12-31'),
        ].reverse();
        expect(selectPeriodRow(closed, null, '2026-12-03')?.formationId).toBe(
            'b',
        );
    });
    it('行が無ければ null', () => {
        expect(selectPeriodRow([], null, '2026-12-03')).toBeNull();
    });
});

describe('toEditCars', () => {
    it('号車の順で、vehicle の無い号車は飛ばす', () => {
        const row = formation('a', null, null, [
            car(2, '10702'),
            car(1, '10701'),
            car(3, null),
        ]);
        expect(toEditCars(row)).toEqual([
            { vehicleId: 'id-1', vehicleNumber: '10701' },
            { vehicleId: 'id-2', vehicleNumber: '10702' },
        ]);
    });
    it('vehicleFormations が無ければ空', () => {
        expect(toEditCars(formation('a', null, null))).toEqual([]);
    });
});

describe('toEditRows', () => {
    it('全車に同じ記録 → all、一部だけ → 車両番号の配列', () => {
        const row = formation('a', null, null, [
            car(1, '10701', [
                livery('2020-01-01', 'sotetsu-10000-group'),
                {
                    modifiedOn: '2021-01-01',
                    kind: 'equipment',
                    value: null,
                    description: 'x',
                },
            ]),
            car(2, '10702', [livery('2020-01-01', 'sotetsu-10000-group')]),
        ]);
        const rows = toEditRows(row);
        expect(rows).toHaveLength(2);
        expect(rows.map(omitKey)).toEqual([
            {
                modifiedOn: '2021-01-01',
                kind: 'equipment',
                value: null,
                description: 'x',
                vehicles: ['10701'],
            },
            {
                modifiedOn: '2020-01-01',
                kind: 'livery',
                value: 'sotetsu-10000-group',
                description: null,
                vehicles: 'all',
            },
        ]);
        expect(new Set(rows.map((r) => r.key)).size).toBe(2);
    });
    it('別の編成にいたころの記録も行になり、古い値もそのまま残る', () => {
        const row = formation('a', '2020-01-01', null, [
            car(1, '10701', [livery('2005-01-01', '10000-ynb')]),
            car(2, '10702'),
        ]);
        const rows = toEditRows(row);
        expect(rows).toHaveLength(1);
        expect(rows[0].value).toBe('10000-ynb');
        expect(rows[0].vehicles).toEqual(['10701']);
    });
    it('同じ車両の同じ記録は 1 件にまとまり、保存でも 1 件になる', () => {
        const row = formation('a', null, null, [
            car(1, '10701', [
                livery('2020-01-01', 'sotetsu-10000-group'),
                livery('2020-01-01', 'sotetsu-10000-group'),
            ]),
            car(2, '10702'),
        ]);
        const rows = toEditRows(row);
        expect(rows).toHaveLength(1);
        expect(rows[0].vehicles).toEqual(['10701']);
        expect(expandToRecords(rows, toEditCars(row))).toHaveLength(1);
    });
    it('vehicle の無い号車があっても、実在する全車に記録があれば all で、実在する車だけに広がる', () => {
        const row = formation('a', null, null, [
            car(1, '10701', [livery('2020-01-01', 'sotetsu-10000-group')]),
            car(2, null),
            car(3, '10703', [livery('2020-01-01', 'sotetsu-10000-group')]),
        ]);
        const rows = toEditRows(row);
        expect(rows).toHaveLength(1);
        expect(rows[0].vehicles).toBe('all');
        expect(
            expandToRecords(rows, toEditCars(row)).map((r) => r.vehicleId),
        ).toEqual(['id-1', 'id-3']);
    });
    it('同じ内容の行が 2 つあっても、同じ車両の同じ記録は 1 件にする', () => {
        const row = formation('a', null, null, [
            car(1, '10701'),
            car(2, '10702'),
        ]);
        const cars = toEditCars(row);
        const base = {
            modifiedOn: '2024-01-01',
            kind: 'renewal',
            value: null,
            description: '内装',
        };
        const records = expandToRecords(
            [
                { key: 'r0', ...base, vehicles: 'all' },
                { key: 'r1', ...base, vehicles: ['10702'] },
            ],
            cars,
        );
        expect(records.map((r) => r.vehicleId)).toEqual(['id-1', 'id-2']);
    });
    it('1 両の行でも all になり 1 件に広がる', () => {
        const row = formation('a', null, null, [
            car(1, '10701', [livery(null, 'sotetsu-10000-group')]),
        ]);
        const rows = toEditRows(row);
        expect(rows[0].vehicles).toBe('all');
        expect(expandToRecords(rows, toEditCars(row))).toHaveLength(1);
    });
});

describe('expandToRecords', () => {
    const cars = [
        { vehicleId: 'id-1', vehicleNumber: '10701' },
        { vehicleId: 'id-2', vehicleNumber: '10702' },
    ];
    const base = {
        key: 'r0',
        modifiedOn: '2020-01-01',
        kind: 'livery',
        value: 'sotetsu-10000-group',
        description: null,
    };
    it('all は全車ぶんになる', () => {
        expect(expandToRecords([{ ...base, vehicles: 'all' }], cars)).toEqual([
            {
                vehicleId: 'id-1',
                modifiedOn: '2020-01-01',
                kind: 'livery',
                value: 'sotetsu-10000-group',
                description: null,
            },
            {
                vehicleId: 'id-2',
                modifiedOn: '2020-01-01',
                kind: 'livery',
                value: 'sotetsu-10000-group',
                description: null,
            },
        ]);
    });
    it('車両番号は id に直し、無い番号は飛ばし、空文字は null にする', () => {
        const out = expandToRecords(
            [
                {
                    ...base,
                    value: '',
                    description: '',
                    vehicles: ['10702', '99999'],
                },
            ],
            cars,
        );
        expect(out).toEqual([
            {
                vehicleId: 'id-2',
                modifiedOn: '2020-01-01',
                kind: 'livery',
                value: null,
                description: null,
            },
        ]);
    });
    it('toEditRows の結果を広げると元の記録と同じ集合になる', () => {
        const row = formation('a', null, null, [
            car(1, '10701', [
                livery('2020-01-01', 'sotetsu-10000-group'),
                livery(null, '10000-ynb'),
            ]),
            car(2, '10702', [livery('2020-01-01', 'sotetsu-10000-group')]),
        ]);
        const expected = (row.vehicleFormations ?? []).flatMap((vf) =>
            (vf.vehicle?.modifications ?? []).map((m) => ({
                vehicleId: vf.vehicleId,
                ...m,
            })),
        );
        const actual = expandToRecords(toEditRows(row), toEditCars(row));
        const sort = (a: object[]) =>
            a.map((x) => JSON.stringify(x, Object.keys(x).sort())).sort();
        expect(sort(actual)).toEqual(sort(expected));
    });
});

describe('liveryCandidates', () => {
    it('10000', () => {
        expect(liveryCandidates('10000')).toEqual([
            'sotetsu-10000-group',
            'sotetsu-10000-ynb',
        ]);
    });
    it('7000 は new7000 も含む', () => {
        expect(liveryCandidates('7000')).toEqual([
            'sotetsu-7000',
            'sotetsu-new7000-red',
            'sotetsu-new7000-group',
        ]);
    });
    it('大文字小文字を区別しない', () => {
        expect(liveryCandidates('E233-7000')).toEqual(['jr-e233-7000']);
    });
    it('合うものが無ければ全部', () => {
        expect(liveryCandidates('99999')).toEqual([...LIVERIES]);
    });
});

describe('isDirty', () => {
    const a: EditRow = {
        key: 'r0',
        modifiedOn: '2020-01-01',
        kind: 'livery',
        value: 'v',
        description: null,
        vehicles: ['10701', '10702'],
    };
    it('同じなら false（key は無視）', () => {
        expect(
            isDirty([a], [{ ...a, key: 'z', vehicles: [...a.vehicles] }]),
        ).toBe(false);
    });
    it('1 か所違えば true', () => {
        expect(isDirty([a], [{ ...a, value: 'w' }])).toBe(true);
        expect(isDirty([a], [{ ...a, vehicles: ['10701'] }])).toBe(true);
        expect(isDirty([a], [{ ...a, vehicles: 'all' }])).toBe(true);
        expect(isDirty([a], [])).toBe(true);
    });
});
