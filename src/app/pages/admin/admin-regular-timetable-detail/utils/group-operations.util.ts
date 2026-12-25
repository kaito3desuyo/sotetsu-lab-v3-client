import { compareOperationNumbers } from 'src/app/core/utils/generate-operation-sort-number';
import {
    compareGroupNames,
    deriveGroupName,
} from 'src/app/shared/operation-group.util';

/** 群に当てはまらない運用番号を入れる群の名前 */
const OTHER_GROUP_NAME = 'その他';

export interface OperationGroup<T> {
    name: string;
    operations: T[];
}

/**
 * 運用を運用群ごとに分ける。群の並びは compareGroupNames、群の中は compareOperationNumbers。
 * 群が決まらない運用番号は「その他」として末尾に置く。
 */
export function groupOperations<T extends { operationNumber: string }>(
    operations: readonly T[],
): OperationGroup<T>[] {
    const map = new Map<string, T[]>();
    for (const operation of operations) {
        const name =
            deriveGroupName(operation.operationNumber) ?? OTHER_GROUP_NAME;
        map.set(name, [...(map.get(name) ?? []), operation]);
    }
    return [...map.entries()]
        .sort(([a], [b]) => {
            if (a === OTHER_GROUP_NAME) return b === OTHER_GROUP_NAME ? 0 : 1;
            if (b === OTHER_GROUP_NAME) return -1;
            return compareGroupNames(a, b);
        })
        .map(([name, items]) => ({
            name,
            operations: [...items].sort((a, b) =>
                compareOperationNumbers(a.operationNumber, b.operationNumber),
            ),
        }));
}
