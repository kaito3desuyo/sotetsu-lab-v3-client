/** 運転日の前後を比べて、足した日と外した日を昇順で返す */
export function diffOperatingDates(
    before: readonly string[],
    after: readonly string[],
): { added: string[]; removed: string[] } {
    const beforeSet = new Set(before);
    const afterSet = new Set(after);
    return {
        added: [...afterSet].filter((d) => !beforeSet.has(d)).sort(),
        removed: [...beforeSet].filter((d) => !afterSet.has(d)).sort(),
    };
}
