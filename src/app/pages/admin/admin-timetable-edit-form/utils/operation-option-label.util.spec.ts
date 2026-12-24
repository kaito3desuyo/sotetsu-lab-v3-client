import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationOptionGroup } from './operation-option-groups.util';
import {
    describeSelectedOperations,
    nearestOperatingDateLabel,
    selectedOperationLabels,
} from './operation-option-label.util';

const op = (operationId: string, operationNumber: string) =>
    ({ operationId, operationNumber }) as OperationDetailsDto;

const groups: OperationOptionGroup[] = [
    {
        calendarId: 'reg',
        label: '平日',
        kind: 'regular',
        operatingDates: [],
        operations: [op('r54', '54'), op('r12', '12K(変)')],
    },
    {
        calendarId: 'sp-a',
        label: '臨時Aの日',
        kind: 'special',
        operatingDates: ['2027-03-18', '2027-03-19'],
        operations: [op('a16', '16K(変)'), op('a12', '12K(変)')],
    },
    {
        calendarId: 'sp-b',
        label: '臨時Bの日',
        kind: 'special',
        operatingDates: ['2026-11-01', '2026-12-01'],
        operations: [op('b12', '12K(変)')],
    },
];
const today = '2026-12-24';

describe('describeSelectedOperations', () => {
    it('選んだ運番を選択肢の並びの順に「・」でつなぐ。括弧は添えない', () => {
        expect(describeSelectedOperations(['a16', 'r54'], groups, today)).toBe(
            '54・16K(変)',
        );
    });

    it('選んでいなければ空', () => {
        expect(describeSelectedOperations([], groups, today)).toBe('');
    });

    it('同じ運番号を 2 つ以上選んだときだけ、臨時の運番に直近の運転日を添える（定期には添えない）', () => {
        expect(
            describeSelectedOperations(['r12', 'a12', 'b12'], groups, today),
        ).toBe('12K(変)・12K(変)（3/18）・12K(変)（12/1）');
    });
});

describe('nearestOperatingDateLabel', () => {
    it('今日以後で最も早い日、無ければ過去で最も遅い日', () => {
        expect(
            nearestOperatingDateLabel(['2026-12-30', '2026-12-25'], today),
        ).toBe('12/25');
        expect(
            nearestOperatingDateLabel(['2026-11-01', '2026-12-01'], today),
        ).toBe('12/1');
        expect(nearestOperatingDateLabel([], today)).toBeNull();
    });
});

describe('selectedOperationLabels', () => {
    it('閉じた欄と同じ決まりで、運番ごとの表示と運番のダイヤを返す', () => {
        expect(
            selectedOperationLabels(['r12', 'a12', 'r54'], groups, today),
        ).toEqual([
            { operationId: 'r54', calendarId: 'reg', label: '54' },
            { operationId: 'r12', calendarId: 'reg', label: '12K(変)' },
            {
                operationId: 'a12',
                calendarId: 'sp-a',
                label: '12K(変)（3/18）',
            },
        ]);
    });
});
