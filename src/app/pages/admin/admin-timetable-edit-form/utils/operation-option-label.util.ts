import { IAdminTimetableEditFormTrip } from '../interfaces/admin-timetable-edit-form.interface';
import { OperationOptionGroup } from './operation-option-groups.util';

/** 列車のフォームたちで選んでいる運番（運用の id）の集まり */
export function selectedOperationIdSet(
    tripForms: readonly IAdminTimetableEditFormTrip[],
): Set<string> {
    return new Set(
        tripForms.flatMap((form) => form.controls.operationIds.value),
    );
}

/**
 * 臨時ダイヤの直近の運転日を「M/D」にする。今日以後で最も早い日、無ければ過去で最も遅い日。
 * 運転日が無ければ null
 */
export function nearestOperatingDateLabel(
    operatingDates: readonly string[],
    today: string,
): string | null {
    const sorted = [...operatingDates].sort();
    const date = sorted.find((d) => d >= today) ?? sorted[sorted.length - 1];
    if (!date) return null;
    const [, month, day] = date.split('-').map(Number);
    return `${month}/${day}`;
}

/**
 * 閉じた運用番号の欄に出す文字。選んだ運番を選択肢の並びの順に「・」でつなぐ（括弧は添えない）。
 * 同じ運番号を 2 つ以上選んだときだけ、臨時ダイヤの運番の後ろに直近の運転日を「（M/D）」で添える
 */
export function describeSelectedOperations(
    operationIds: readonly string[],
    groups: readonly OperationOptionGroup[],
    today: string,
): string {
    const selected = groups.flatMap((group) =>
        group.operations
            .filter((o) => operationIds.includes(o.operationId))
            .map((o) => ({ group, number: o.operationNumber })),
    );
    const counts = new Map<string, number>();
    for (const { number } of selected) {
        counts.set(number, (counts.get(number) ?? 0) + 1);
    }
    return selected
        .map(({ group, number }) => {
            if ((counts.get(number) ?? 0) < 2 || group.kind !== 'special') {
                return number;
            }
            const date = nearestOperatingDateLabel(group.operatingDates, today);
            return date ? `${number}（${date}）` : number;
        })
        .join('・');
}
