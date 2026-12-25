import { RETIRED_OPERATION_NUMBER } from 'src/app/shared/operation-group.util';

/**
 * 記号の位に使う最大の文字コード。2 文字ぶんを 1 未満の小数にするため、
 * これを超える文字は丸める。
 */
const MAX_CODE = 65534;
const CODE_RANGE = 65536;
/** 休車（100）の並べ替え値。K の最大（2 + 2 桁）より大きい。 */
const RETIRED_SORT_NUMBER = '9999';

/**
 * 後ろの記号（`(変)` など）を、0 より大きく 1 より小さい小数にする。
 * 先頭 2 文字を文字コードの順に並べる（記号どうしは文字列の順）。
 */
function suffixToFraction(suffix: string): number {
    const code = (index: number) =>
        Math.min(suffix.codePointAt(index) ?? 0, MAX_CODE);
    return (code(0) * CODE_RANGE + code(1) + 1) / CODE_RANGE ** 2;
}

/**
 * 運用番号を並べ替え用の数字の文字列にする（使う側は `Number(...)` で比べる）。
 *
 * - 末尾が英大文字 1 字（G・K）なら、先頭に 1・2 を付ける（`16K` → `216`）。
 * - 休車の 100 は K の後ろ（どの番号よりも後ろ）に置くため、9999 にする。
 * - 頭の「数字＋英字」の後ろに記号が続くものは、頭の値に小数を足して
 *   同じ頭のすぐ後ろに置く（`16K(変)` → `216.xxx`）。記号の無いものが先で、
 *   記号どうしは文字列の順。
 */
export function generateOperationSortNumber(num: string): string {
    if (num === RETIRED_OPERATION_NUMBER) return RETIRED_SORT_NUMBER;
    const head = num.match(/^(\d+[A-Z]?)([^0-9A-Za-z].*)$/s);
    if (head) {
        return String(
            Number(generateOperationSortNumber(head[1])) +
                suffixToFraction(head[2]),
        );
    }

    const alphabetMap = new Map([
        ['G', '1'],
        ['K', '2'],
    ]);
    const matcher = /[A-Z]{1}$/;

    const number = num.replace(matcher, '');
    const alphabet = num.match(matcher)?.[0] ?? '';

    if (matcher.test(num)) {
        return `${alphabetMap.get(alphabet)}${number}`;
    } else {
        return num;
    }
}

/** 運用番号の比べ方（記号なし → G → K）。`sort` にそのまま渡せる。 */
export function compareOperationNumbers(a: string, b: string): number {
    return (
        Number(generateOperationSortNumber(a)) -
        Number(generateOperationSortNumber(b))
    );
}
