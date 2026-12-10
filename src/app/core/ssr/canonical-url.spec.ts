import { canonicalPath, urlHasParam } from './canonical-url';

describe('canonicalPath', () => {
    it('条件の無い URL はそのまま', () => {
        expect(canonicalPath('/timetable/station')).toBe('/timetable/station');
        expect(canonicalPath('/')).toBe('/');
    });

    it('条件（行列の引数）は残し、鍵の順に並べる', () => {
        expect(
            canonicalPath('/timetable/station;trip_direction=1;station_id=s1'),
        ).toBe('/timetable/station;station_id=s1;trip_direction=1');
    });

    it('行列の引数が重なれば、ページが読む後の値だけを残す', () => {
        expect(
            canonicalPath('/operation/table;calendar_id=a;calendar_id=b'),
        ).toBe('/operation/table;calendar_id=b');
    });

    it('query は鍵の順に並べ、重なれば最初の値だけを残す', () => {
        expect(canonicalPath('/train-location?b=2&a=1&a=3')).toBe(
            '/train-location?a=1&b=2',
        );
    });

    it('計測の引数と # を落とす', () => {
        expect(
            canonicalPath(
                '/train-location;route_id=r1?utm_source=x&utm_medium=y&gclid=z&fbclid=w#top',
            ),
        ).toBe('/train-location;route_id=r1');
    });
});

describe('urlHasParam', () => {
    it('行列の引数に鍵があれば true', () => {
        expect(
            urlHasParam('/timetable/all-line;calendar_id=a;trip_block_id=b', [
                'trip_block_id',
            ]),
        ).toBe(true);
    });

    it('鍵が無ければ false', () => {
        expect(
            urlHasParam('/timetable/all-line;calendar_id=a', ['trip_block_id']),
        ).toBe(false);
    });

    it('query に鍵があれば true', () => {
        expect(
            urlHasParam('/timetable/all-line?trip_block_id=b', [
                'trip_block_id',
            ]),
        ).toBe(true);
    });

    it('最後でない区間の行列の引数でも true', () => {
        expect(urlHasParam('/a;trip_block_id=x/b', ['trip_block_id'])).toBe(
            true,
        );
    });

    it('補助アウトレットの子の区間でも true', () => {
        expect(
            urlHasParam('/a(side:b;trip_block_id=x)', ['trip_block_id']),
        ).toBe(true);
    });

    it('鍵の指定が空なら常に false', () => {
        expect(urlHasParam('/timetable/all-line;trip_block_id=b', [])).toBe(
            false,
        );
    });
});
