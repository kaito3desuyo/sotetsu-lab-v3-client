import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RecordsOperationRouteComponent } from './records-operation-route.component';

const stations = [
    { stationId: 's1', stationName: 'かしわ台' },
    { stationId: 's2', stationName: '海老名' },
    { stationId: 's3', stationName: '横浜' },
];
const trip = (
    id: string,
    departure: string,
    start: string,
    end: string,
    depotOut = false,
    depotIn = false,
) => ({
    tripOperationListId: id,
    startStationId: start,
    endStationId: end,
    startTime: { departureDays: 0, departureTime: departure },
    endTime: { arrivalDays: 0, arrivalTime: departure },
    trip: { depotOut, depotIn },
});
const row = (calendarLabel: string, calendarId: string, trips: unknown[]) => ({
    calendarLabel,
    calendarId,
    trips: { operation: {}, trips },
});

function create(rows: unknown[]) {
    TestBed.configureTestingModule({
        imports: [RecordsOperationRouteComponent],
        providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(RecordsOperationRouteComponent);
    fixture.componentRef.setInput('operationNumber', '70');
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('stations', stations);
    fixture.detectChanges();
    return fixture;
}
const text = (f: ReturnType<typeof create>): string =>
    (f.nativeElement.textContent as string).replace(/\s+/g, ' ');

describe('RecordsOperationRouteComponent', () => {
    it('ダイヤの名前のあとに、先頭の始発駅と出庫、最後の終着駅と入庫を 1 行に出す', () => {
        const fixture = create([
            row('平日ダイヤ', 'c1', [
                trip('b', '12:00:00', 's2', 's1', false, true),
                trip('a', '06:00:00', 's1', 's2', true, false),
            ]),
        ]);
        const q = (id: string): string =>
            fixture.nativeElement
                .querySelector(`[data-testid="${id}"]`)
                .textContent.replace(/\s+/g, ' ')
                .trim();
        expect(q('route-calendar')).toBe('平日ダイヤ');
        expect(q('route-line')).toBe('かしわ台 出庫 → かしわ台 入庫');
        const rowEl = fixture.nativeElement.querySelector(
            '[data-testid="route-row"]',
        );
        expect(rowEl.firstElementChild).toBe(
            rowEl.querySelector('[data-testid="route-calendar"]'),
        );
    });

    it('出庫・入庫でなければ発・着の文言にする', () => {
        const fixture = create([
            row('平日ダイヤ', 'c1', [
                trip('a', '06:00:00', 's1', 's2'),
                trip('b', '12:00:00', 's2', 's3'),
            ]),
        ]);
        expect(text(fixture)).toContain('かしわ台 発 → 横浜 着');
    });

    it('見出し「行路」は 1 つで、2 行のときリンクはそれぞれのダイヤの id を持つ', () => {
        const fixture = create([
            row('平日ダイヤ', 'c1', [trip('a', '06:00:00', 's1', 's2')]),
            row('土休日ダイヤ', 'c2', [trip('b', '07:00:00', 's2', 's3')]),
        ]);
        expect(fixture.nativeElement.querySelectorAll('h2')).toHaveLength(1);
        const links = Array.from(
            fixture.nativeElement.querySelectorAll('a'),
        ) as HTMLAnchorElement[];
        expect(links.map((a) => a.getAttribute('href'))).toEqual([
            '/timetable/operation;operation_number=70;calendar_id=c1',
            '/timetable/operation;operation_number=70;calendar_id=c2',
        ]);
        expect(links[0]).toHaveTextContent('運用別時刻表で見る');
    });

    it('rows が空の配列のときは何も出さない', () => {
        const fixture = create([]);
        expect(text(fixture).trim()).toBe('');
        expect(fixture.nativeElement.querySelector('h2')).toBeNull();
    });

    it('列車の無い行は出さず、行が無ければ何も出さない', () => {
        const fixture = create([row('平日ダイヤ', 'c1', [])]);
        expect(text(fixture).trim()).toBe('');
    });
});
