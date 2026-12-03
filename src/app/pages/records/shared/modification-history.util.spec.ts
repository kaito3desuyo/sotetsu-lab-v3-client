import {
    ModificationRecord,
    buildModificationHistory,
    formatSlashDate,
    toModificationRow,
} from './modification-history.util';

const livery = (
    value: string | null,
    modifiedOn: string | null,
): ModificationRecord => ({
    modifiedOn,
    kind: 'livery',
    value,
    description: null,
});

const cars = (numbers: string[]) =>
    numbers.map((vehicleNumber) => ({ vehicleNumber }));

describe('modification-history.util', () => {
    describe('buildModificationHistory', () => {
        it('全車両が同じ日にリニューアルなら 1 行で all', () => {
            const renewal: ModificationRecord = {
                modifiedOn: '2021-04-01',
                kind: 'renewal',
                value: null,
                description: '内装更新',
            };
            const history = buildModificationHistory(cars(['A', 'B']), {
                A: [renewal],
                B: [renewal],
            });
            expect(history).toEqual([{ ...renewal, vehicles: 'all' }]);
        });

        it('1 両だけの塗り替えはその車両番号を持ち、新しい順で日付なしは最後', () => {
            const history = buildModificationHistory(cars(['A', 'B']), {
                A: [
                    livery('sotetsu-8000-red', null),
                    livery('sotetsu-8000-ynb', '2022-05-01'),
                ],
                B: [livery('sotetsu-8000-red', null)],
            });
            expect(history).toEqual([
                {
                    modifiedOn: '2022-05-01',
                    kind: 'livery',
                    value: 'sotetsu-8000-ynb',
                    description: null,
                    vehicles: ['A'],
                },
                {
                    modifiedOn: null,
                    kind: 'livery',
                    value: 'sotetsu-8000-red',
                    description: null,
                    vehicles: 'all',
                },
            ]);
        });

        it('日付が同じでも説明が違えば別の行、組成に無い車両の記録は出さない', () => {
            const a: ModificationRecord = {
                modifiedOn: '2021-04-01',
                kind: 'equipment',
                value: null,
                description: 'VVVF',
            };
            const history = buildModificationHistory(cars(['A', 'B']), {
                A: [a, { ...a, description: 'SIV' }],
                B: [a],
                Z: [livery('sotetsu-7000', null)],
            });
            expect(history.map((h) => [h.description, h.vehicles])).toEqual([
                ['VVVF', 'all'],
                ['SIV', ['A']],
            ]);
        });

        it('記録が無ければ空', () => {
            expect(buildModificationHistory(cars(['A']), {})).toEqual([]);
        });
    });

    it('日付は YYYY/M/D（0 を付けない）', () => {
        expect(formatSlashDate('2019-04-29')).toBe('2019/4/29');
    });

    it('塗り替えは外観の名前に説明を続ける。全車なら「全車」', () => {
        expect(
            toModificationRow({
                modifiedOn: '2024-03-01',
                kind: 'livery',
                value: 'sotetsu-10000-ynb',
                description: '月までしか分からない',
                vehicles: 'all',
            }),
        ).toEqual({
            date: '2024/3/1',
            kind: '塗り替え',
            content: '10000 の YNB（月までしか分からない）',
            target: '全車',
        });
    });

    it('日付が無ければ「新製時」。対象は車両番号を「・」でつなぐ', () => {
        expect(
            toModificationRow({
                modifiedOn: null,
                kind: 'livery',
                value: 'sotetsu-7000',
                description: null,
                vehicles: ['7710', '7125'],
            }),
        ).toEqual({
            date: '新製時',
            kind: '塗り替え',
            content: '7000',
            target: '7710・7125',
        });
    });

    it('塗り替え以外は説明を出す。知らない種類はそのまま出す', () => {
        expect(
            toModificationRow({
                modifiedOn: '2020-01-01',
                kind: 'equipment',
                value: null,
                description: 'VVVF を SiC に更新',
                vehicles: 'all',
            }),
        ).toMatchObject({ kind: '機器更新', content: 'VVVF を SiC に更新' });
        expect(
            toModificationRow({
                modifiedOn: '2020-01-01',
                kind: 'renewal',
                value: null,
                description: null,
                vehicles: 'all',
            }),
        ).toMatchObject({ kind: 'リニューアル', content: '' });
        expect(
            toModificationRow({
                modifiedOn: '2020-01-01',
                kind: 'platform-door',
                value: null,
                description: null,
                vehicles: 'all',
            }).kind,
        ).toBe('ホームドア対応');
        expect(
            toModificationRow({
                modifiedOn: '2022-12-14',
                kind: 'exterior',
                value: null,
                description: '前灯を移設',
                vehicles: 'all',
            }),
        ).toMatchObject({ kind: '外観の変更', content: '前灯を移設' });
        expect(
            toModificationRow({
                modifiedOn: '2020-01-01',
                kind: 'other',
                value: null,
                description: null,
                vehicles: 'all',
            }).kind,
        ).toBe('other');
    });

    it('表に無い塗装の値はそのまま出す', () => {
        expect(
            toModificationRow({
                modifiedOn: '2020-01-01',
                kind: 'livery',
                value: 'unknown-x',
                description: null,
                vehicles: 'all',
            }).content,
        ).toBe('unknown-x');
    });
});
