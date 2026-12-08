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

function create(trips: unknown[], calendarId: string | null = null) {
    TestBed.configureTestingModule({
        imports: [RecordsOperationRouteComponent],
        providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(RecordsOperationRouteComponent);
    fixture.componentRef.setInput('operationNumber', '70');
    fixture.componentRef.setInput('trips', { operation: {}, trips });
    fixture.componentRef.setInput('stations', stations);
    fixture.componentRef.setInput('calendarId', calendarId);
    fixture.detectChanges();
    return fixture;
}
const text = (f: ReturnType<typeof create>): string =>
    (f.nativeElement.textContent as string).replace(/\s+/g, ' ');

describe('RecordsOperationRouteComponent', () => {
    it('出発時刻の順の先頭の始発駅と出庫、最後の終着駅と入庫を 1 行に出す', () => {
        const fixture = create([
            trip('b', '12:00:00', 's2', 's1', false, true),
            trip('a', '06:00:00', 's1', 's2', true, false),
        ]);
        expect(text(fixture)).toContain('かしわ台 出庫 → かしわ台 入庫');
    });

    it('出庫・入庫でなければ発・着の文言にする', () => {
        const fixture = create([
            trip('a', '06:00:00', 's1', 's2'),
            trip('b', '12:00:00', 's2', 's3'),
        ]);
        expect(text(fixture)).toContain('かしわ台 発 → 横浜 着');
    });

    it('運用別時刻表へのリンクを置く', () => {
        const fixture = create([trip('a', '06:00:00', 's1', 's2')]);
        expect(fixture.nativeElement.querySelector('a')).toHaveAttribute(
            'href',
            '/timetable/operation;operation_number=70',
        );
    });

    it('ダイヤが分かるときは、そのダイヤの運用別時刻表へリンクする', () => {
        const fixture = create([trip('a', '06:00:00', 's1', 's2')], 'c9');
        expect(fixture.nativeElement.querySelector('a')).toHaveAttribute(
            'href',
            '/timetable/operation;operation_number=70;calendar_id=c9',
        );
    });

    it('列車が無ければ何も出さない', () => {
        const fixture = create([]);
        expect(text(fixture).trim()).toBe('');
    });
});
