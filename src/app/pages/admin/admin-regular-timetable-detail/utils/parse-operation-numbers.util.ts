import { compareOperationNumbers } from 'src/app/core/utils/generate-operation-sort-number';

export const MAX_OPERATION_NUMBERS = 200;
export const MAX_OPERATION_NUMBER_LENGTH = 10;

export interface OperationNumbersPreview {
    /** 追加する番号（番号順） */
    toAdd: string[];
    /** 既にある運用（追加しない） */
    existing: string[];
    /** 入力の中で 2 回目以降に出た番号（1 つずつ） */
    duplicates: string[];
    /** 10 文字を超える番号 */
    tooLong: string[];
    canSubmit: boolean;
}

/** 貼り付けた運用番号を読み、追加する番号・既にある番号・重複・長すぎる番号に分ける */
export function parseOperationNumbers(
    input: string,
    existingNumbers: readonly string[],
): OperationNumbersPreview {
    const tokens = input
        .normalize('NFKC')
        .toUpperCase()
        .split(/[\s,、，]+/)
        .filter((t) => t !== '');
    const seen = new Set<string>();
    const duplicates: string[] = [];
    const unique: string[] = [];
    for (const token of tokens) {
        if (seen.has(token)) {
            if (!duplicates.includes(token)) duplicates.push(token);
            continue;
        }
        seen.add(token);
        unique.push(token);
    }
    const existingSet = new Set(existingNumbers);
    const existing = unique
        .filter((n) => existingSet.has(n))
        .sort(compareOperationNumbers);
    const toAdd = unique
        .filter((n) => !existingSet.has(n))
        .sort(compareOperationNumbers);
    const tooLong = unique.filter(
        (n) => n.length > MAX_OPERATION_NUMBER_LENGTH,
    );
    return {
        toAdd,
        existing,
        duplicates,
        tooLong,
        canSubmit:
            tooLong.length === 0 &&
            toAdd.length >= 1 &&
            toAdd.length <= MAX_OPERATION_NUMBERS,
    };
}
