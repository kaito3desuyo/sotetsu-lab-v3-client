import {
    buildCalendarOperationScope,
    isCancellableCalendarTrip,
    operationLinkCalendarId,
    operationNumberOfList,
    pickCalendarModeOperationList,
    pickLastTripOperationList,
    pickTripOperationList,
} from './pick-trip-operation-list.util';

const list = (operationId: string, operationNumber = operationId) => ({
    operationId,
    operation: { operationNumber },
});

describe('pickTripOperationList', () => {
    it('通常の行と臨時の写しがあり、写しが先頭でも、許す運用の行を選ぶ', () => {
        const trip = {
            tripOperationLists: [list('copy', '95G'), list('regular', '95G')],
        };
        expect(
            pickTripOperationList(trip, new Set(['regular']))?.operationId,
        ).toBe('regular');
    });

    it('置き換えの日は、その日の運用に入る写しの行を選ぶ', () => {
        const trip = {
            tripOperationLists: [list('regular', '95G'), list('copy', '95G')],
        };
        expect(
            pickTripOperationList(trip, new Set(['copy']))?.operationId,
        ).toBe('copy');
    });

    it('許す運用に合う行が無い、または範囲が空・未指定なら先頭の行', () => {
        const trip = { tripOperationLists: [list('a'), list('b')] };
        expect(pickTripOperationList(trip, new Set(['z']))?.operationId).toBe(
            'a',
        );
        expect(pickTripOperationList(trip, new Set())?.operationId).toBe('a');
        expect(pickTripOperationList(trip)?.operationId).toBe('a');
        expect(pickTripOperationList(trip, null)?.operationId).toBe('a');
    });

    it('行が無い列車は undefined', () => {
        expect(
            pickTripOperationList({ tripOperationLists: [] }),
        ).toBeUndefined();
        expect(pickTripOperationList({})).toBeUndefined();
        expect(pickTripOperationList(undefined)).toBeUndefined();
    });
});

describe('pickLastTripOperationList', () => {
    it('合う行のうち最後を選び、合わなければ最後の行', () => {
        const trip = {
            tripOperationLists: [list('a'), list('copy'), list('b')],
        };
        expect(
            pickLastTripOperationList(trip, new Set(['a', 'b']))?.operationId,
        ).toBe('b');
        expect(
            pickLastTripOperationList(trip, new Set(['z']))?.operationId,
        ).toBe('b');
    });
});

describe('pickCalendarModeOperationList', () => {
    const scope = buildCalendarOperationScope(
        'open',
        new Map([
            ['open', [{ operationId: 'regular', operationNumber: '95G' }]],
            [
                'special',
                [{ operationId: 'special-op', operationNumber: '91K' }],
            ],
        ]),
    );

    it('定期の列車は、写しが先頭でも開いたダイヤの運用の行を選ぶ', () => {
        const trip = {
            calendarId: 'open',
            tripOperationLists: [list('copy', '95G'), list('regular', '95G')],
        };
        expect(pickCalendarModeOperationList(trip, scope)?.operationId).toBe(
            'regular',
        );
    });

    it('運休日つきのダイヤの列車は、開いたダイヤの運用の行を選ぶ', () => {
        const trip = {
            calendarId: 'cancellable',
            tripOperationLists: [list('copy', '95G'), list('regular', '95G')],
        };
        expect(pickCalendarModeOperationList(trip, scope)?.operationId).toBe(
            'regular',
        );
    });

    it('臨時ダイヤの列車は、その臨時の運用の行を選ぶ', () => {
        const trip = {
            calendarId: 'special',
            tripOperationLists: [
                list('regular', '95G'),
                list('special-op', '91K'),
            ],
        };
        expect(pickCalendarModeOperationList(trip, scope)?.operationId).toBe(
            'special-op',
        );
    });

    it('範囲が無ければ先頭の行', () => {
        const trip = {
            calendarId: 'open',
            tripOperationLists: [list('copy'), list('regular')],
        };
        expect(pickCalendarModeOperationList(trip, null)?.operationId).toBe(
            'copy',
        );
    });
});

describe('operationNumberOfList', () => {
    const scope = buildCalendarOperationScope(
        'open',
        new Map([
            [
                'special',
                [{ operationId: 'special-op', operationNumber: '91K' }],
            ],
        ]),
    );

    it('行の operation を優先し、無ければ範囲の運用から引く', () => {
        expect(operationNumberOfList(list('x', '95G'), scope)).toBe('95G');
        expect(
            operationNumberOfList({ operationId: 'special-op' }, scope),
        ).toBe('91K');
    });

    it('引けなければ undefined（「undefined」の文字にしない）', () => {
        expect(operationNumberOfList({ operationId: 'unknown' }, scope)).toBe(
            undefined,
        );
        expect(operationNumberOfList(undefined, scope)).toBeUndefined();
    });
});

describe('operationLinkCalendarId / isCancellableCalendarTrip', () => {
    const scope = buildCalendarOperationScope(
        'open',
        new Map([
            ['open', [{ operationId: 'op', operationNumber: '1K' }]],
            [
                'special',
                [{ operationId: 'special-op', operationNumber: '91K' }],
            ],
        ]),
    );

    it('臨時ダイヤの列車のリンクは臨時のダイヤ、それ以外は開いたダイヤ', () => {
        expect(
            operationLinkCalendarId({ calendarId: 'special' }, scope, 'open'),
        ).toBe('special');
        expect(
            operationLinkCalendarId({ calendarId: 'open' }, scope, 'open'),
        ).toBe('open');
        expect(
            operationLinkCalendarId({ calendarId: 'cancel' }, scope, 'open'),
        ).toBe('open');
        expect(operationLinkCalendarId({}, null, 'open')).toBe('open');
    });

    it('運休日つきは、開いた定期でも臨時でもない列車', () => {
        expect(
            isCancellableCalendarTrip({ calendarId: 'cancel' }, scope, 'open'),
        ).toBe(true);
        expect(
            isCancellableCalendarTrip({ calendarId: 'special' }, scope, 'open'),
        ).toBe(false);
        expect(
            isCancellableCalendarTrip({ calendarId: 'open' }, scope, 'open'),
        ).toBe(false);
        // 臨時の一覧を取れなかった（範囲が無い）ときも、定期の列車は運休日つきにしない
        expect(
            isCancellableCalendarTrip({ calendarId: 'open' }, null, 'open'),
        ).toBe(false);
        // 範囲が無いと臨時と見分けられないので、ほかのダイヤの列車も運休日つきにしない
        expect(
            isCancellableCalendarTrip({ calendarId: 'special' }, null, 'open'),
        ).toBe(false);
    });
});
