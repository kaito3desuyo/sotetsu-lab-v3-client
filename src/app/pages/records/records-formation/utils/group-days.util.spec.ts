import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { buildGroupDays, UNKNOWN_GROUP_NAME } from './group-days.util';

let seq = 0;
const sighting = (
    operationNumber: string | null,
    inferred = false,
): OperationSightingDetailsDto =>
    ({
        operationSightingId: `s${++seq}`,
        operation: operationNumber ? { operationNumber } : undefined,
        sightedAsOperation: inferred
            ? { operationId: 'x', operationNumber: 'x' }
            : null,
    }) as OperationSightingDetailsDto;

describe('buildGroupDays', () => {
    it('空の入力は群も日も無い', () => {
        expect(buildGroupDays({})).toEqual({ groups: [], sightedDays: 0 });
    });

    it('3 日とも 71 なら 7群 3日・71 3日', () => {
        const result = buildGroupDays({
            '2026-12-01': [sighting('71')],
            '2026-12-02': [sighting('71')],
            '2026-12-03': [sighting('71')],
        });
        expect(result.sightedDays).toBe(3);
        expect(result.groups).toEqual([
            {
                groupName: '7群',
                days: 3,
                inferredDays: 0,
                operations: [
                    { operationNumber: '71', days: 3, inferredDays: 0 },
                ],
            },
        ]);
    });

    it('1 日に 71 › 81 と移った日は両方の群に 1 日ずつ数える', () => {
        const result = buildGroupDays({
            '2026-12-01': [sighting('71'), sighting('81')],
        });
        expect(result.sightedDays).toBe(1);
        expect(result.groups.map((g) => [g.groupName, g.days])).toEqual([
            ['7群', 1],
            ['8群', 1],
        ]);
    });

    it('1 日に 71 › 72 › 71 と戻っても 71 は 1 日、7群も 1 日', () => {
        const result = buildGroupDays({
            '2026-12-01': [sighting('71'), sighting('72'), sighting('71')],
        });
        expect(result.groups).toEqual([
            {
                groupName: '7群',
                days: 1,
                inferredDays: 0,
                operations: [
                    { operationNumber: '71', days: 1, inferredDays: 0 },
                    { operationNumber: '72', days: 1, inferredDays: 0 },
                ],
            },
        ]);
    });

    it('推定だけの日は推定の日に数える', () => {
        const result = buildGroupDays({
            '2026-12-01': [sighting('71', true)],
        });
        expect(result.groups[0].inferredDays).toBe(1);
        expect(result.groups[0].operations[0].inferredDays).toBe(1);
    });

    it('同じ日に同じ群の推定と目撃が混ざれば群は推定にしない', () => {
        const result = buildGroupDays({
            '2026-12-01': [sighting('71', true), sighting('72')],
        });
        const [group] = result.groups;
        expect(group.inferredDays).toBe(0);
        expect(group.operations).toEqual([
            { operationNumber: '71', days: 1, inferredDays: 1 },
            { operationNumber: '72', days: 1, inferredDays: 0 },
        ]);
    });

    it('同じ運番の推定と目撃が混ざる日は推定にしない', () => {
        const result = buildGroupDays({
            '2026-12-01': [sighting('71', true), sighting('71')],
        });
        expect(result.groups[0].operations[0].inferredDays).toBe(0);
    });

    it('運用の付いていない目撃だけの日は「不明」に 1 日、運番の行は作らない', () => {
        const result = buildGroupDays({ '2026-12-01': [sighting(null)] });
        expect(result.groups).toEqual([
            {
                groupName: UNKNOWN_GROUP_NAME,
                days: 1,
                inferredDays: 0,
                operations: [],
            },
        ]);
        expect(UNKNOWN_GROUP_NAME).toBe('不明');
    });

    it('形の合わない運番は「不明」の群に入れ、運番の行には出す', () => {
        const result = buildGroupDays({ '2026-12-01': [sighting('X1')] });
        expect(result.groups).toEqual([
            {
                groupName: '不明',
                days: 1,
                inferredDays: 0,
                operations: [
                    { operationNumber: 'X1', days: 1, inferredDays: 0 },
                ],
            },
        ]);
    });

    it('群は 記号なし → G → K → 休 → 不明 の順に並ぶ', () => {
        const result = buildGroupDays({
            '2026-12-01': [sighting('81')],
            '2026-12-02': [sighting('71')],
            '2026-12-03': [sighting('100')],
            '2026-12-04': [sighting('31G')],
            '2026-12-05': [sighting(null)],
        });
        expect(result.groups.map((g) => g.groupName)).toEqual([
            '7群',
            '8群',
            'G群（目黒線）',
            '休',
            '不明',
        ]);
        expect(result.sightedDays).toBe(5);
    });

    it('群の中の運番は数の順に並ぶ', () => {
        const result = buildGroupDays({
            '2026-12-01': [sighting('72')],
            '2026-12-02': [sighting('70')],
            '2026-12-03': [sighting('71')],
        });
        expect(
            result.groups[0].operations.map((o) => o.operationNumber),
        ).toEqual(['70', '71', '72']);
    });

    it('目撃の無い日（空の配列）は数えない', () => {
        const result = buildGroupDays({
            '2026-12-01': [],
            '2026-12-02': [sighting('71')],
        });
        expect(result.sightedDays).toBe(1);
    });
});
