import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import {
    isGroupShownByDefault,
    OperationOptionGroup,
} from './operation-option-groups.util';

function op(operationId: string): OperationDetailsDto {
    return { operationId, operationNumber: operationId } as OperationDetailsDto;
}

function group(
    overrides: Partial<OperationOptionGroup> = {},
): OperationOptionGroup {
    return {
        calendarId: 'c',
        label: 'ダイヤ',
        kind: 'special',
        operatingDates: [],
        operations: [op('op-1')],
        ...overrides,
    };
}

describe('isGroupShownByDefault', () => {
    const today = '2026-12-24';

    it('定期は常に出す', () => {
        expect(
            isGroupShownByDefault(group({ kind: 'regular' }), today, new Set()),
        ).toBe(true);
    });

    it('臨時で今日以後の運転日があれば出す', () => {
        expect(
            isGroupShownByDefault(
                group({ operatingDates: ['2026-12-01', '2026-12-24'] }),
                today,
                new Set(),
            ),
        ).toBe(true);
    });

    it('臨時で運転日が全部過去・選んだ運番もなければ出さない', () => {
        expect(
            isGroupShownByDefault(
                group({ operatingDates: ['2026-12-23'] }),
                today,
                new Set(['other']),
            ),
        ).toBe(false);
    });

    it('臨時で運転日が全部過去でも、選んだ運番がその臨時の運用にあれば出す', () => {
        expect(
            isGroupShownByDefault(
                group({ operatingDates: ['2026-12-23'] }),
                today,
                new Set(['op-1']),
            ),
        ).toBe(true);
    });
});
