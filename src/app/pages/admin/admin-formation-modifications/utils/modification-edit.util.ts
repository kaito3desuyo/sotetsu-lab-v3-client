import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';
import { ReplaceModificationRecordDto } from 'src/app/libs/formation/usecase/dtos/replace-modification-record.dto';
import { LIVERIES } from 'src/app/pages/records/shared/livery';
import {
    ModificationRecord,
    VehicleModifications,
    buildModificationHistory,
} from 'src/app/pages/records/shared/modification-history.util';

export interface EditCar {
    vehicleId: string;
    vehicleNumber: string;
}

export interface EditRow {
    key: string;
    modifiedOn: string | null;
    kind: string;
    value: string | null;
    description: string | null;
    /** 車両番号。全車なら 'all' */
    vehicles: string[] | 'all';
}

/**
 * 直す組成の行を選ぶ。日付は 'YYYY-MM-DD' の文字列のまま比べる。
 * formationId があればその行（無ければ null）。無ければ今日を含む行、それも無ければ startDate が最も新しい行。
 */
export const selectPeriodRow = (
    rows: FormationDetailsDto[],
    formationId: string | null,
    today: string,
): FormationDetailsDto | null => {
    if (formationId !== null) {
        return rows.find((r) => r.formationId === formationId) ?? null;
    }
    const current = rows.find(
        (r) =>
            (r.startDate === null || r.startDate <= today) &&
            (r.endDate === null || r.endDate >= today),
    );
    if (current) return current;
    let newest: FormationDetailsDto | null = null;
    for (const r of rows) {
        if (
            newest === null ||
            (r.startDate !== null &&
                (newest.startDate === null || r.startDate > newest.startDate))
        ) {
            newest = r;
        }
    }
    return newest;
};

export const toEditCars = (row: FormationDetailsDto): EditCar[] =>
    [...(row.vehicleFormations ?? [])]
        .sort((a, b) => a.carNumber - b.carNumber)
        .flatMap((vf) =>
            vf.vehicle
                ? [
                      {
                          vehicleId: vf.vehicleId,
                          vehicleNumber: vf.vehicle.vehicleNumber,
                      },
                  ]
                : [],
        );

/**
 * 組成の全車両の記録を、画面で直す行にする。
 * 同じ車両の全く同じ記録（日付・種類・値・説明が同じ）は 1 行にまとまり、保存しても 1 件になる。
 */
export const toEditRows = (row: FormationDetailsDto): EditRow[] => {
    const modifications: Record<string, ModificationRecord[]> = {};
    for (const vf of row.vehicleFormations ?? []) {
        if (vf.vehicle) {
            modifications[vf.vehicle.vehicleNumber] =
                vf.vehicle.modifications ?? [];
        }
    }
    return buildModificationHistory(
        toEditCars(row),
        modifications as VehicleModifications,
    ).map((entry, index) => ({ ...entry, key: `r${index}` }));
};

export const expandToRecords = (
    rows: EditRow[],
    cars: EditCar[],
): ReplaceModificationRecordDto[] => {
    const seen = new Set<string>();
    return rows
        .flatMap((row) => {
            const targets =
                row.vehicles === 'all'
                    ? cars
                    : row.vehicles.flatMap((n) => {
                          const c = cars.find((x) => x.vehicleNumber === n);
                          return c ? [c] : [];
                      });
            return targets.map((c) => ({
                vehicleId: c.vehicleId,
                modifiedOn: row.modifiedOn,
                kind: row.kind,
                value: row.value === '' ? null : row.value,
                description: row.description === '' ? null : row.description,
            }));
        })
        .filter((r) => {
            // 同じ車両に同じ記録を 2 件送らない
            const key = JSON.stringify([
                r.vehicleId,
                r.modifiedOn,
                r.kind,
                r.value,
                r.description,
            ]);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
};

/** 形式に合う塗装の値。会社名と頭の new を外した残りで比べる。合うものが無ければ全部。 */
export const liveryCandidates = (vehicleType: string): string[] => {
    const type = vehicleType.toLowerCase();
    const matched = LIVERIES.filter((value) => {
        const rest = value.slice(value.indexOf('-') + 1).replace(/^new/, '');
        return rest === type || rest.startsWith(`${type}-`);
    });
    return matched.length > 0 ? [...matched] : [...LIVERIES];
};

const sameVehicles = (
    a: EditRow['vehicles'],
    b: EditRow['vehicles'],
): boolean => {
    if (a === 'all' || b === 'all') return a === b;
    return a.length === b.length && a.every((v, i) => v === b[i]);
};

export const isDirty = (initial: EditRow[], current: EditRow[]): boolean =>
    initial.length !== current.length ||
    initial.some((a, i) => {
        const b = current[i];
        return (
            a.modifiedOn !== b.modifiedOn ||
            a.kind !== b.kind ||
            a.value !== b.value ||
            a.description !== b.description ||
            !sameVehicles(a.vehicles, b.vehicles)
        );
    });
