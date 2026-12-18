import { AgencyDetailsDto } from 'src/app/libs/agency/usecase/dtos/agency-details.dto';
import { buildRouteChipOptions } from './route-chip-options.util';

const AGENCIES = [
    { agencyId: 'a-sotetsu', agencyName: '相鉄' },
    { agencyId: 'a-jr', agencyName: 'JR東日本' },
] as AgencyDetailsDto[];

describe('buildRouteChipOptions', () => {
    const routes = [
        { routeId: 'r-jr', routeName: '埼京線', agencyId: 'a-jr' },
        {
            routeId: 'r-izumino',
            routeName: 'いずみ野線',
            agencyId: 'a-sotetsu',
        },
        { routeId: 'r-main', routeName: '本線', agencyId: 'a-sotetsu' },
        { routeId: 'r-new', routeName: '新線', agencyId: 'a-sotetsu' },
    ];

    it('会社ごとにまとめ、会社の中は系統順（routeOrder）にし、順に無い路線は渡した順で後ろに付ける', () => {
        const options = buildRouteChipOptions(routes, AGENCIES, [
            'r-main',
            'r-izumino',
            'r-jr',
        ]);

        expect(options.map((o) => [o.group, o.value])).toEqual([
            ['相鉄', 'r-main'],
            ['相鉄', 'r-izumino'],
            ['相鉄', 'r-new'],
            ['JR東日本', 'r-jr'],
        ]);
    });

    it('入力の並びが違っても、同じ系統順なら同じ並びになる', () => {
        const order = ['r-main', 'r-izumino', 'r-jr'];
        const ordered = routes.filter((r) => order.includes(r.routeId));
        const a = buildRouteChipOptions(ordered, AGENCIES, order);
        const b = buildRouteChipOptions(
            [...ordered].reverse(),
            AGENCIES,
            order,
        );

        expect(b.map((o) => o.value)).toEqual(a.map((o) => o.value));
        expect(a.map((o) => o.value)).toEqual(['r-main', 'r-izumino', 'r-jr']);
    });
});
