/**
 * 1 マスの中で隣り合う同じ番号を 1 つにまとめる。途中入出庫で区切った区間ごとの目撃が、
 * 同じ番号で続けて並ぶのを防ぐ。離れて同じ番号が戻るときはまとめない。
 * まとめた番号は最初の区間の id を持ち、区間がすべて推定のときだけ inferred にする。
 */
export function collapseRepeated<T extends { id: string; inferred: boolean }>(
    entries: readonly T[],
    key: (entry: T) => string | null,
): T[] {
    const result: T[] = [];
    for (const entry of entries) {
        const last = result.at(-1);
        if (last && key(last) === key(entry)) {
            result[result.length - 1] = {
                ...last,
                inferred: last.inferred && entry.inferred,
            };
        } else {
            result.push({ ...entry });
        }
    }
    return result;
}
