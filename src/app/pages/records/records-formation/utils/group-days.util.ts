import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import {
    compareGroupNames,
    deriveGroupName,
} from 'src/app/shared/operation-group.util';

/** 運用が付いていない目撃と、群の規則に合わない運番をまとめる群 */
export const UNKNOWN_GROUP_NAME = '不明';

export interface OperationDayCount {
    operationNumber: string;
    days: number;
    inferredDays: number;
}

export interface GroupDayCount {
    groupName: string;
    days: number;
    inferredDays: number;
    /** 運番の順（localeCompare の numeric）。運用の付いていない目撃は行を作らない */
    operations: OperationDayCount[];
}

export interface GroupDaysSummary {
    groups: GroupDayCount[];
    /** 目撃（推定を含む）のある日の数 */
    sightedDays: number;
}

/** 推定の印は、その日の目撃がすべて推定のときだけ立てたまま残す */
const markDay = (
    dayMarks: Map<string, boolean>,
    key: string,
    inferred: boolean,
): void => {
    dayMarks.set(key, (dayMarks.get(key) ?? true) && inferred);
};

const addDay = (
    counts: { days: number; inferredDays: number },
    inferred: boolean,
): void => {
    counts.days += 1;
    if (inferred) counts.inferredDays += 1;
};

/**
 * 月の目撃を、運用群・運番ごとに充当された日数へまとめる。
 * 1 日に 2 つ以上の運用に入った日は、入った群と運番を全部数える（割合は出さない）。
 */
export function buildGroupDays(
    sightingsByDate: Readonly<
        Record<string, readonly OperationSightingDetailsDto[]>
    >,
): GroupDaysSummary {
    const groups = new Map<
        string,
        GroupDayCount & { byNumber: Map<string, OperationDayCount> }
    >();
    let sightedDays = 0;

    for (const sightings of Object.values(sightingsByDate)) {
        if (sightings.length === 0) continue;
        sightedDays += 1;

        // その日の群・運番ごとの「推定だけか」
        const groupMarks = new Map<string, boolean>();
        const numberMarks = new Map<string, boolean>();
        const numberGroup = new Map<string, string>();
        for (const s of sightings) {
            const inferred = !!s.sightedAsOperation;
            const operationNumber = s.operation?.operationNumber;
            const groupName =
                deriveGroupName(operationNumber) ?? UNKNOWN_GROUP_NAME;
            markDay(groupMarks, groupName, inferred);
            if (operationNumber) {
                markDay(numberMarks, operationNumber, inferred);
                numberGroup.set(operationNumber, groupName);
            }
        }

        for (const [groupName, inferred] of groupMarks) {
            const group = groups.get(groupName) ?? {
                groupName,
                days: 0,
                inferredDays: 0,
                operations: [],
                byNumber: new Map<string, OperationDayCount>(),
            };
            groups.set(groupName, group);
            addDay(group, inferred);
        }
        for (const [operationNumber, inferred] of numberMarks) {
            const group = groups.get(numberGroup.get(operationNumber)!)!;
            const count = group.byNumber.get(operationNumber) ?? {
                operationNumber,
                days: 0,
                inferredDays: 0,
            };
            group.byNumber.set(operationNumber, count);
            addDay(count, inferred);
        }
    }

    const sorted = [...groups.values()]
        .map(({ byNumber, ...group }) => ({
            ...group,
            operations: [...byNumber.values()].sort((a, b) =>
                a.operationNumber.localeCompare(b.operationNumber, undefined, {
                    numeric: true,
                }),
            ),
        }))
        .sort((a, b) => {
            const aUnknown = a.groupName === UNKNOWN_GROUP_NAME;
            const bUnknown = b.groupName === UNKNOWN_GROUP_NAME;
            if (aUnknown !== bUnknown) return aUnknown ? 1 : -1;
            return compareGroupNames(a.groupName, b.groupName);
        });

    return { groups: sorted, sightedDays };
}
