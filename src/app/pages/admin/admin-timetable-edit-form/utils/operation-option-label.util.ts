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

/** 選んだ運番 1 つぶんの表示（運番号と、重なるときだけ添える運転日） */
export interface SelectedOperationLabel {
    operationId: string;
    calendarId: string;
    label: string;
}

/**
 * 選んだ運番を選択肢の並びの順に並べ、それぞれの表示を付ける。
 * 同じ運番号を 2 つ以上選んだときのみ、臨時ダイヤの運番の後ろに直近の運転日を「（M/D）」で添える
 */
export function selectedOperationLabels(
    operationIds: readonly string[],
    groups: readonly OperationOptionGroup[],
    today: string,
): SelectedOperationLabel[] {
    const selected = groups.flatMap((group) =>
        group.operations
            .filter((o) => operationIds.includes(o.operationId))
            .map((o) => ({
                group,
                operationId: o.operationId,
                number: o.operationNumber,
            })),
    );
    const counts = new Map<string, number>();
    for (const { number } of selected) {
        counts.set(number, (counts.get(number) ?? 0) + 1);
    }
    return selected.map(({ group, operationId, number }) => {
        let label = number;
        if ((counts.get(number) ?? 0) >= 2 && group.kind === 'special') {
            const date = nearestOperatingDateLabel(group.operatingDates, today);
            if (date) label = `${number}（${date}）`;
        }
        return { operationId, calendarId: group.calendarId, label };
    });
}

/** 閉じた運用番号の欄に出す、運番ごとの表示（選択肢の並びの順） */
export function describeSelectedOperationItems(
    operationIds: readonly string[],
    groups: readonly OperationOptionGroup[],
    today: string,
): string[] {
    return selectedOperationLabels(operationIds, groups, today).map(
        (o) => o.label,
    );
}

/** 閉じた運用番号の欄に出す文字。選んだ運番の表示を「・」でつなぐ（括弧は添えない） */
export function describeSelectedOperations(
    operationIds: readonly string[],
    groups: readonly OperationOptionGroup[],
    today: string,
): string {
    return selectedOperationLabels(operationIds, groups, today)
        .map((o) => o.label)
        .join('・');
}
