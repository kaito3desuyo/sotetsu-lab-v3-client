import { retiredFormations } from './retired-formations.util';

const row = (
    formationNumber: string,
    endDate: string | null,
    vehicleType = '7000',
    agencyId = 's',
) =>
    ({
        formationId: `${formationNumber}-${endDate}`,
        formationNumber,
        agencyId,
        vehicleType,
        endDate,
    }) as never;

describe('retiredFormations', () => {
    const today = '2027-01-01';

    it('どの期間も今日より前に終わった編成だけを、番号ごとに 1 つ返す', () => {
        const result = retiredFormations(
            [
                row('7712', '2007-11-21'),
                row('7712', '2019-05-12'),
                row('8701', '2021-09-15', '8000'),
                row('8708', null, '8000'),
            ],
            today,
        );
        expect(result.map((f) => f.formationNumber)).toEqual(['7712', '8701']);
    });

    it('組み換えで分かれた行は、並びによらず最後に終わった行を返す', () => {
        const [formation] = retiredFormations(
            [row('7712', '2019-05-12'), row('7712', '2007-11-21')],
            today,
        );
        expect(formation.endDate).toBe('2019-05-12');
    });

    it('前の期間が終わっていても、今も続く期間があれば引退にしない', () => {
        expect(
            retiredFormations(
                [row('9999', '2020-01-01'), row('9999', null)],
                today,
            ),
        ).toEqual([]);
    });

    it('api が項目ごと省いた終わりの日は、続いているものとして扱う', () => {
        const open = {
            formationId: 'a',
            formationNumber: '10701',
            agencyId: 's',
        } as never;
        expect(retiredFormations([open], today)).toEqual([]);
    });

    it('今日が最後の日の編成は、まだ引退にしない', () => {
        expect(retiredFormations([row('8702', today)], today)).toEqual([]);
    });

    it('同じ番号でも会社が違えば別の編成として見る', () => {
        const result = retiredFormations(
            [
                row('5051', '2005-01-23', '5000', 's'),
                row('5051', null, '5050', 't'),
            ],
            today,
        );
        expect(result.map((f) => f.agencyId)).toEqual(['s']);
    });
});
