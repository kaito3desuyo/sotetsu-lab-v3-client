import { TestBed } from '@angular/core/testing';
import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { TimetableFormationStore } from './timetable-formation.store';

describe('Store: TimetableFormation', () => {
    let store: InstanceType<typeof TimetableFormationStore>;
    beforeEach(() => {
        store = TestBed.inject(TimetableFormationStore);
    });

    it('取得の世代は新しいものだけが最新', () => {
        const a = store.nextFetchSeq();
        const b = store.nextFetchSeq();
        expect(store.isLatestFetch(a)).toBe(false);
        expect(store.isLatestFetch(b)).toBe(true);
        expect(store.currentFetchSeq()).toBe(b);
    });

    it('operationIdByNumber は、その日の列車と目撃から運用番号で運用 ID を引く（チップを行路図へのリンクにするため）', () => {
        store.addTrips({
            'op-12': { operation: { operationNumber: '12' } },
        } as never);
        store.setSightings([
            {
                operationSightingId: 's1',
                operationId: 'op-31K',
                operation: { operationNumber: '31K' },
            },
            { operationSightingId: 's2', operationId: 'op-x' },
        ] as never);

        expect(store.operationIdByNumber()).toEqual({
            '12': 'op-12',
            '31K': 'op-31K',
        });
    });

    it('setFirstOperationId は検索の時刻も入れ、startDay で消える', () => {
        store.setFirstOperationId('op', 12 * 3600);
        expect(store.firstOperationId()).toBe('op');
        expect(store.firstOperationAtSeconds()).toBe(12 * 3600);
        store.setFirstOperationId('op');
        expect(store.firstOperationAtSeconds()).toBeNull();
        store.setFirstOperationId('op', 100);
        store.startDay({
            formationNumber: '1',
            date: '2026-11-11',
            dateKind: 'today',
        });
        expect(store.firstOperationAtSeconds()).toBeNull();
    });

    it('取得前は notFound / noCalendar を立てない', () => {
        expect(store.notFound()).toBe(false);
        expect(store.noCalendar()).toBe(false);
    });

    it('canSelectTomorrow は今日の画面で明日の運用があるときだけ true', () => {
        store.startDay({
            formationNumber: '1',
            date: '2026-11-11',
            dateKind: 'today',
        });
        expect(store.canSelectTomorrow()).toBe(false);
        store.setTomorrowOperationId('op');
        expect(store.canSelectTomorrow()).toBe(true);
        store.startDay({
            formationNumber: '1',
            date: '2026-11-12',
            dateKind: 'tomorrow',
        });
        store.setTomorrowOperationId('op');
        expect(store.canSelectTomorrow()).toBe(false);
    });

    it('読み込み中の印が積まれて外れる', () => {
        store.enableLoading();
        expect(store.isLoading()).toBe(true);
        store.disableLoading();
        expect(store.isLoading()).toBe(false);
    });

    it('loadError のときは notFound / noCalendar を立てない', () => {
        store.setLoaded(true);
        expect(store.noCalendar()).toBe(true);
        expect(store.notFound()).toBe(true);
        store.setLoadError(true);
        expect(store.noCalendar()).toBe(false);
        expect(store.notFound()).toBe(false);
    });

    it('todaysSightings に同日引き継ぎの写しを元の目撃と重ねて出さない', () => {
        store.setFormation({
            formationId: 'f1',
            formationNumber: '8713',
        } as FormationDetailsDto);
        const original = {
            operationSightingId: 's1',
            formationId: 'f1',
            operationId: 'op16',
            sightingTime: '2026-11-11T09:00:00+09:00',
        } as OperationSightingDetailsDto;
        store.setSightings([
            original,
            {
                ...original,
                operationSightingId: 's1#15K',
                carriedFromSightingId: 's1',
                operationId: 'op15',
                sightedAsOperation: {
                    operationId: 'op16',
                    operationNumber: '16K',
                },
            } as OperationSightingDetailsDto,
        ]);
        expect(
            store.todaysSightings().map((s) => s.operationSightingId),
        ).toEqual(['s1']);
    });
});
