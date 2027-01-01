import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';

/**
 * 全期間の編成の行から、引退した編成を番号ごとに 1 つ（最後の行）返す。組み換えのたびに行が分かれるので、
 * その番号のどの行も今日より前に終わっているものだけを引退とする。
 */
export function retiredFormations(
    rows: readonly FormationDetailsDto[],
    /** 'YYYY-MM-DD' */
    today: string,
): FormationDetailsDto[] {
    const keyOf = (row: FormationDetailsDto) =>
        `${row.agencyId}/${row.formationNumber}`;
    const active = new Set(
        rows.filter((row) => !row.endDate || row.endDate >= today).map(keyOf),
    );
    const retired = new Map<string, FormationDetailsDto>();
    for (const row of rows) {
        const key = keyOf(row);
        if (active.has(key)) continue;
        const last = retired.get(key);
        if (!last || (row.endDate ?? '') > (last.endDate ?? '')) {
            retired.set(key, row);
        }
    }
    return [...retired.values()];
}
