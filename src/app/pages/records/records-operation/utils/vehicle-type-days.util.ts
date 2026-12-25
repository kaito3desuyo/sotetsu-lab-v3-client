import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';

/**
 * 形式ごとの目撃された日数。1 日に 2 つの形式があれば両方に 1 日ずつ数える。
 * 形式が空・無しは null（不明）。日数の多い順、同じなら形式の名前順、null は最後。
 */
export function countVehicleTypeDays(
    sightingsByDate: Record<string, OperationSightingDetailsDto[]>,
): { vehicleType: string | null; days: number }[] {
    const counts = new Map<string | null, number>();
    for (const sightings of Object.values(sightingsByDate)) {
        const types = new Set<string | null>(
            sightings.map(
                (sighting) => sighting.formation?.vehicleType || null,
            ),
        );
        for (const type of types) {
            counts.set(type, (counts.get(type) ?? 0) + 1);
        }
    }
    return [...counts.entries()]
        .map(([vehicleType, days]) => ({ vehicleType, days }))
        .sort((a, b) => {
            if (a.vehicleType === null) return 1;
            if (b.vehicleType === null) return -1;
            return (
                b.days - a.days || a.vehicleType.localeCompare(b.vehicleType)
            );
        });
}
