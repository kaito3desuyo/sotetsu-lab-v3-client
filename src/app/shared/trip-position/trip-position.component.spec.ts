import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { TripClassDetailsDto } from 'src/app/libs/trip-class/usecase/dtos/trip-class-details.dto';
import { TripOperationListWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-operation-list-details.dto';
import { TripPosition, TripPositionComponent } from './trip-position.component';

const stations = [
    { stationId: 's-yokohama', stationName: '横浜' },
    { stationId: 's-ebina', stationName: '海老名' },
] as StationDetailsDto[];

const tripClasses = [
    {
        tripClassId: 'tc-rapid',
        tripClassName: '快速',
        tripClassColor: '#0000ff',
    },
] as TripClassDetailsDto[];

function tol(params: {
    from: string;
    fromTime: string;
    to: string;
    toTime: string;
    depotIn?: boolean;
    depotOut?: boolean;
    id?: string;
    calendarId?: string | null;
}): TripOperationListWithTimesDto {
    return {
        tripOperationListId: params.id ?? 'tol',
        trip: {
            tripNumber: '2021',
            tripClassId: 'tc-rapid',
            tripDirection: 0,
            tripBlockId: 'tb',
            calendarId: params.calendarId ?? null,
            depotIn: params.depotIn ?? false,
            depotOut: params.depotOut ?? false,
        },
        startTime: { stationId: params.from, departureTime: params.fromTime },
        endTime: { stationId: params.to, arrivalTime: params.toTime },
    } as TripOperationListWithTimesDto;
}

describe('TripPositionComponent', () => {
    let fixture: ComponentFixture<TripPositionComponent>;

    function render(position: TripPosition): string {
        fixture.componentRef.setInput('position', position);
        fixture.detectChanges();
        return (fixture.nativeElement as HTMLElement).textContent
            ?.replace(/arrow_forward/g, '→')
            .replace(/\s+/g, ' ')
            .trim() as string;
    }

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TripPositionComponent],
            providers: [provideRouter([])],
        }).compileComponents();

        fixture = TestBed.createComponent(TripPositionComponent);
        fixture.componentRef.setInput('stations', stations);
        fixture.componentRef.setInput('tripClasses', tripClasses);
    });

    describe('臨時の列車の ◆', () => {
        const running = (calendarId: string | null) => ({
            current: tol({
                from: 's-yokohama',
                fromTime: '11:17:00',
                to: 's-ebina',
                toTime: '11:53:00',
                calendarId,
            }),
        });
        const mark = (): HTMLElement | null =>
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-special-trip-mark',
            );

        it('臨時のダイヤの列車は種別の左隣に ◆ を出す', () => {
            fixture.componentRef.setInput(
                'specialCalendarIds',
                new Set(['sp-1']),
            );
            const text = render(running('sp-1'));

            expect(mark()?.textContent?.trim()).toBe('◆');
            expect(mark()?.nextElementSibling?.tagName).toBe('APP-TRIP-LABEL');
            expect(text).toBe('◆ 快速 2021 横浜 11:17 → 海老名 11:53');
        });

        it('定期のダイヤの列車には出さない', () => {
            fixture.componentRef.setInput(
                'specialCalendarIds',
                new Set(['sp-1']),
            );
            render(running('reg'));

            expect(mark()).toBeNull();
        });

        it('臨時の id が渡されなければ出さない', () => {
            render(running('sp-1'));

            expect(mark()).toBeNull();
        });

        it('現在の列車が無い（出庫前など）ときは出さない', () => {
            fixture.componentRef.setInput(
                'specialCalendarIds',
                new Set(['sp-1']),
            );
            render({
                next: tol({
                    from: 's-yokohama',
                    fromTime: '11:17:00',
                    to: 's-ebina',
                    toTime: '11:53:00',
                    calendarId: 'sp-1',
                    depotOut: true,
                }),
            });

            expect(mark()).toBeNull();
        });
    });

    it('走行中は種別・列番と発着を出す', () => {
        const text = render({
            current: tol({
                from: 's-yokohama',
                fromTime: '11:17:00',
                to: 's-ebina',
                toTime: '11:53:00',
            }),
        });

        expect(text).toBe('快速 2021 横浜 11:17 → 海老名 11:53');
    });

    it('出庫前は「出庫前○」から次列車の始発駅へ', () => {
        const text = render({
            next: tol({
                from: 's-ebina',
                fromTime: '18:16:00',
                to: 's-yokohama',
                toTime: '18:50:00',
                depotOut: true,
            }),
        });

        expect(text).toBe('出庫前○ → 海老名 18:16');
    });

    it('同じ駅で折り返す間隙は「停車中」', () => {
        const text = render({
            prev: tol({
                from: 's-ebina',
                fromTime: '10:40:00',
                to: 's-yokohama',
                toTime: '11:20:00',
            }),
            next: tol({
                from: 's-yokohama',
                fromTime: '11:28:00',
                to: 's-ebina',
                toTime: '12:00:00',
            }),
        });

        expect(text).toBe('横浜 11:20 → 停車中 11:28');
    });

    it('入庫を挟む間隙は「一時入庫」', () => {
        const text = render({
            prev: tol({
                from: 's-yokohama',
                fromTime: '09:00:00',
                to: 's-ebina',
                toTime: '09:33:00',
                depotIn: true,
            }),
            next: tol({
                from: 's-ebina',
                fromTime: '16:16:00',
                to: 's-yokohama',
                toTime: '16:50:00',
            }),
        });

        expect(text).toBe('海老名 09:33 → 一時入庫 16:16');
    });

    it('最終列車の後は「入庫済△」', () => {
        const text = render({
            prev: tol({
                from: 's-yokohama',
                fromTime: '07:50:00',
                to: 's-ebina',
                toTime: '08:23:00',
                depotIn: true,
            }),
        });

        expect(text).toBe('海老名 08:23 → 入庫済△');
    });

    describe('入出庫をともなわない運番変更（depot=false）', () => {
        const to = (rule: number, operationNumber = '15K') => ({
            tripOperationListId: 'x',
            tripId: 'x',
            operationId: 'op-2',
            operationNumber,
            stationId: 's-ebina',
            rule,
        });
        const link = (id: string, p: object) => ({
            tripOperationListId: id,
            tripId: id,
            operationId: 'op-1',
            previous: null,
            next: null,
            ...p,
        });

        it('別の運用から来る列車の手前は「出庫前○」', () => {
            fixture.componentRef.setInput('links', [
                link('n', { previous: to(2, '16K') }),
            ]);
            const text = render({
                next: tol({
                    id: 'n',
                    from: 's-ebina',
                    fromTime: '18:16:00',
                    to: 's-yokohama',
                    toTime: '18:50:00',
                }),
            });
            expect(text).toBe('16K から□ → 海老名 18:16');
        });

        it('別の運用へ移る列車の後は「入庫済△」', () => {
            fixture.componentRef.setInput('links', [
                link('p', { next: to(2) }),
            ]);
            const text = render({
                prev: tol({
                    id: 'p',
                    from: 's-yokohama',
                    fromTime: '07:50:00',
                    to: 's-ebina',
                    toTime: '08:23:00',
                }),
            });
            expect(text).toBe('海老名 08:23 → 15K へ□');
        });

        it('別の運用へ移り、あとで同じ運用に戻ってくる間隙は「停車中」でなく移る先を出す', () => {
            fixture.componentRef.setInput('links', [
                link('p', { next: to(2, '17K') }),
            ]);
            const text = render({
                prev: tol({
                    id: 'p',
                    from: 's-yokohama',
                    fromTime: '08:24:00',
                    to: 's-ebina',
                    toTime: '08:52:00',
                }),
                next: tol({
                    id: 'n',
                    from: 's-ebina',
                    fromTime: '17:09:00',
                    to: 's-yokohama',
                    toTime: '17:34:00',
                }),
            });
            expect(text).toBe('海老名 08:52 → 17K へ□');
        });

        it('入庫も立つ運番変更の間隙は「一時入庫」と移る先を △ で出す', () => {
            fixture.componentRef.setInput('links', [
                link('p', { next: to(2, '15K') }),
            ]);
            const text = render({
                prev: tol({
                    id: 'p',
                    from: 's-yokohama',
                    fromTime: '09:00:00',
                    to: 's-ebina',
                    toTime: '09:33:00',
                    depotIn: true,
                }),
                next: tol({
                    id: 'n',
                    from: 's-ebina',
                    fromTime: '16:16:00',
                    to: 's-yokohama',
                    toTime: '16:50:00',
                }),
            });
            expect(text).toBe('海老名 09:33 → 一時入庫 15K へ△');
        });

        it('入庫も立つ運番変更で続きが別の駅から始まっても「一時入庫」と移る先を出す', () => {
            fixture.componentRef.setInput('links', [
                link('p', { next: to(2, '15K') }),
            ]);
            const text = render({
                prev: tol({
                    id: 'p',
                    from: 's-ebina',
                    fromTime: '11:23:00',
                    to: 's-yokohama',
                    toTime: '11:27:00',
                    depotIn: true,
                }),
                next: tol({
                    id: 'n',
                    from: 's-ebina',
                    fromTime: '20:55:00',
                    to: 's-yokohama',
                    toTime: '21:22:00',
                }),
            });
            expect(text).toBe('横浜 11:27 → 一時入庫 15K へ△');
        });

        it('入出庫も立つ運番変更の端は従来どおり「出庫前○」', () => {
            fixture.componentRef.setInput('links', [
                link('n', { previous: to(2) }),
            ]);
            const text = render({
                next: tol({
                    id: 'n',
                    from: 's-ebina',
                    fromTime: '18:16:00',
                    to: 's-yokohama',
                    toTime: '18:50:00',
                    depotOut: true,
                }),
            });
            expect(text).toBe('出庫前○ → 海老名 18:16');
        });

        it('つながりが無ければ従来どおり「不明？」', () => {
            const text = render({
                next: tol({
                    from: 's-ebina',
                    fromTime: '18:16:00',
                    to: 's-yokohama',
                    toTime: '18:50:00',
                }),
            });
            expect(text).toBe('不明？ → 海老名 18:16');
        });
    });
});
