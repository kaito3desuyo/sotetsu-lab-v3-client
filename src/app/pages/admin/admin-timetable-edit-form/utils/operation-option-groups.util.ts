import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';

/** 運用番号の欄の選択肢のまとまり（ダイヤごとの見出し 1 つぶん） */
export interface OperationOptionGroup {
    calendarId: string;
    /** 見出しの文言。定期・運休日つきの親はダイヤ名、臨時は「<ダイヤ名>の日」 */
    label: string;
    kind: 'regular' | 'special';
    /** 臨時だけ。'yyyy-MM-dd' の昇順 */
    operatingDates: string[];
    /** '100' を除き、generateOperationSortNumber の順 */
    operations: OperationDetailsDto[];
}

/**
 * 見出しを既定で出すか。定期は常に出す。臨時は、運転日が今日以後に残っているか、
 * その列車にすでに運番を付けているときだけ出す（残りは「ほかの臨時ダイヤも出す」で出す）
 */
export function isGroupShownByDefault(
    group: OperationOptionGroup,
    today: string,
    selectedOperationIds: ReadonlySet<string>,
): boolean {
    if (group.kind === 'regular') return true;
    if (group.operatingDates.some((date) => date >= today)) return true;
    return group.operations.some((o) =>
        selectedOperationIds.has(o.operationId),
    );
}
