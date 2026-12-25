import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { countVehicleTypeDays } from './vehicle-type-days.util';

function s(
    id: string,
    formationNumber: string,
    vehicleType: string | null,
): OperationSightingDetailsDto {
    return {
        operationSightingId: id,
        formation: { formationNumber, vehicleType },
    } as unknown as OperationSightingDetailsDto;
}

describe('vehicle-type-days.util', () => {
    it('形式ごとに日数を数え、1 日に 2 つの形式なら両方に数える', () => {
        expect(
            countVehicleTypeDays({
                '2026-11-02': [
                    s('a', '12101', '12000'),
                    s('b', '12101', '12000'),
                ],
                '2026-11-04': [
                    s('c', '12101', '12000'),
                    s('d', '10701', '10000'),
                ],
                '2026-11-05': [s('e', '8701', null)],
            }),
        ).toEqual([
            { vehicleType: '12000', days: 2 },
            { vehicleType: '10000', days: 1 },
            { vehicleType: null, days: 1 },
        ]);
    });
    it('空なら空の配列', () => expect(countVehicleTypeDays({})).toEqual([]));
});
