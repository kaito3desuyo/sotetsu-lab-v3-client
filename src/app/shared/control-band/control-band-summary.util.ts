import {
    FilterChipOption,
    FilterChipValue,
} from '../filter-chips/filter-chip-option.type';

/**
 * 操作帯の細帯に出す要約の部品（docs/design.md「操作帯は貼り付き、どこからでも開ける」）。
 * ページごとの文はページの utils で組み立て、共通の言い回しだけここに置く。
 */
export interface ControlBandSummaryPart {
    /** 通常の幅で出す文 */
    text: string;
    /** 狭い幅（sm 未満）で出す短い書き方。無ければ text のまま */
    short?: string;
}

/** 項目の並びに、空の項目を飛ばして文字列も混ぜて渡せるようにする */
export type ControlBandSummaryInput =
    ControlBandSummaryPart | string | null | undefined;

export function formatFilterPart(labels: string[]): string {
    return labels.length === 0
        ? '絞り込み：なし'
        : `絞り込み中：${labels.join('・')}`;
}

/** 空の項目を飛ばして、項目の並びにそろえる。文字列は短い書き方なしの項目になる */
export function joinSummaryParts(
    parts: ControlBandSummaryInput[],
): ControlBandSummaryPart[] {
    const result: ControlBandSummaryPart[] = [];
    for (const part of parts) {
        if (!part) continue;
        const normalized = typeof part === 'string' ? { text: part } : part;
        if (normalized.text) result.push(normalized);
    }
    return result;
}

/** 項目をつないだ文。読み上げ・題名・spec の確認に使う。短い書き方は使わない */
export function summaryPartsText(
    parts: readonly ControlBandSummaryPart[],
    separator = ' ',
): string {
    return parts.map((part) => part.text).join(separator);
}

function selectedEnabled(
    options: FilterChipOption[],
    selected: FilterChipValue[],
): { enabled: FilterChipOption[]; picked: FilterChipOption[] } {
    const enabled = options.filter((option) => !option.disabled);
    const picked = enabled.filter((option) => selected.includes(option.value));
    return { enabled, picked };
}

/** 絞り込みは「空＝全部」。押せる路線を全部選んでいるときも絞り込み中ではない。 */
export function isRouteFilterActive(
    options: FilterChipOption[],
    selected: FilterChipValue[],
): boolean {
    const { enabled, picked } = selectedEnabled(options, selected);
    return picked.length > 0 && picked.length < enabled.length;
}

/**
 * 「全路線」か、選んだ路線を並べた文。会社の押せる路線が 2 本以上あって全部選んでいれば
 * 「相鉄の 4 路線」にまとめる。「路線：」の前置きは呼ぶ側で付ける。
 */
export function formatRouteFilterSummary(
    options: FilterChipOption[],
    selected: FilterChipValue[],
    short = false,
): string {
    if (!isRouteFilterActive(options, selected)) return '全路線';

    const { enabled, picked } = selectedEnabled(options, selected);
    const parts: string[] = [];
    const doneGroups = new Set<string>();
    for (const option of picked) {
        const group = option.group;
        if (!group) {
            parts.push(option.label);
            continue;
        }
        if (doneGroups.has(group)) continue;
        doneGroups.add(group);
        const enabledInGroup = enabled.filter((o) => o.group === group);
        const pickedInGroup = picked.filter((o) => o.group === group);
        if (
            enabledInGroup.length >= 2 &&
            pickedInGroup.length === enabledInGroup.length
        ) {
            parts.push(
                `${group}${short ? '' : 'の'} ${pickedInGroup.length} 路線`,
            );
        } else {
            parts.push(...pickedInGroup.map((o) => o.label));
        }
    }
    return parts.join('・');
}

/**
 * 路線の項目。「全路線」か「路線：本線・厚木線」。狭い幅では「会社の N 路線」の「の」を落とす
 * （「路線：相鉄 4 路線」）。
 */
export function formatRouteFilterPart(
    options: FilterChipOption[],
    selected: FilterChipValue[],
): ControlBandSummaryPart {
    const text = formatRouteFilterSummary(options, selected);
    if (text === '全路線') return { text };
    const short = formatRouteFilterSummary(options, selected, true);
    return short === text
        ? { text: `路線：${text}` }
        : { text: `路線：${text}`, short: `路線：${short}` };
}
