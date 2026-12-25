import { LIVERY_LABELS, toLivery } from './livery';

/** 車両の改造の記録 1 件（api の `vehicle.modifications[]` から使う項目）。 */
export interface ModificationRecord {
    modifiedOn: string | null;
    kind: string;
    value: string | null;
    description: string | null;
}

/** 車両番号ごとの改造の記録（`modifiedOn` の古い順で null が先）。`buildModificationHistory` の第 2 引数。 */
export type VehicleModifications = Readonly<
    Record<string, readonly ModificationRecord[]>
>;

export interface ModificationEntry {
    modifiedOn: string | null;
    kind: string;
    value: string | null;
    description: string | null;
    vehicles: string[] | 'all';
}

/** 'YYYY-MM-DD' → 'YYYY/M/D' */
export const formatSlashDate = (date: string): string => {
    const [year, month, day] = date.split('-');
    return `${Number(year)}/${Number(month)}/${Number(day)}`;
};

export const MODIFICATION_KIND_LABELS: Readonly<Record<string, string>> = {
    livery: '塗り替え',
    exterior: '外観の変更',
    renewal: 'リニューアル',
    equipment: '機器更新',
    'platform-door': 'ホームドア対応',
};

export interface ModificationRow {
    /** 'YYYY/M/D'。日付が無ければ「新製時」 */
    date: string;
    kind: string;
    /** 塗装の名前・説明。無ければ空 */
    content: string;
    /** 「全車」、または車両番号を「・」でつないだもの */
    target: string;
}

export const toModificationRow = (
    entry: ModificationEntry,
): ModificationRow => {
    const livery = entry.kind === 'livery' ? toLivery(entry.value) : null;
    const name =
        entry.kind === 'livery'
            ? livery
                ? LIVERY_LABELS[livery]
                : (entry.value ?? '')
            : '';
    const content =
        entry.kind === 'livery'
            ? name && entry.description
                ? `${name}（${entry.description}）`
                : name || (entry.description ?? '')
            : (entry.description ?? '');
    return {
        date: entry.modifiedOn ? formatSlashDate(entry.modifiedOn) : '新製時',
        kind: MODIFICATION_KIND_LABELS[entry.kind] ?? entry.kind,
        content,
        target: entry.vehicles === 'all' ? '全車' : entry.vehicles.join('・'),
    };
};

/**
 * その組成の車両の記録を新しい順に（日付の無い記録は最後）。
 * 同じ日・種類・値・説明の記録が組成の全車両にあれば `vehicles` は 'all'。
 */
export const buildModificationHistory = (
    cars: readonly { vehicleNumber: string }[],
    modifications: VehicleModifications,
): ModificationEntry[] => {
    const groups = new Map<
        string,
        { record: ModificationRecord; vehicles: string[] }
    >();
    for (const car of cars) {
        for (const m of modifications[car.vehicleNumber] ?? []) {
            const key = JSON.stringify([
                m.modifiedOn,
                m.kind,
                m.value,
                m.description,
            ]);
            const group = groups.get(key);
            if (!group) {
                groups.set(key, { record: m, vehicles: [car.vehicleNumber] });
            } else if (!group.vehicles.includes(car.vehicleNumber)) {
                group.vehicles.push(car.vehicleNumber);
            }
        }
    }
    return [...groups.values()]
        .map(({ record, vehicles }) => ({
            modifiedOn: record.modifiedOn,
            kind: record.kind,
            value: record.value,
            description: record.description,
            vehicles:
                vehicles.length === cars.length ? ('all' as const) : vehicles,
        }))
        .sort((a, b) => {
            if (a.modifiedOn === b.modifiedOn) return 0;
            if (a.modifiedOn === null) return 1;
            if (b.modifiedOn === null) return -1;
            return a.modifiedOn < b.modifiedOn ? 1 : -1;
        });
};
