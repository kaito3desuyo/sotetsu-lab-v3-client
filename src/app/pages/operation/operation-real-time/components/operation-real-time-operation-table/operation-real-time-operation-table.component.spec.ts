import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DeviceStorage } from 'src/app/core/storage/device-storage';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';
import { OperationCurrentPositionDto } from 'src/app/libs/operation/usecase/dtos/operation-current-position.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { OperationRealTimeStore } from '../../stores/operation-real-time.store';
import { OperationRealTimeOperationTableComponent } from './operation-real-time-operation-table.component';

const operation = (operationNumber: string) =>
    ({
        operationId: `op-${operationNumber}`,
        operationNumber,
    }) as OperationDetailsDto;

const expecting = (formationId: string) =>
    ({
        expectedSighting: { formation: { formationId } },
    }) as OperationSightingTimeCrossSectionDto;

/** 今日の臨時のダイヤ（◆ の判定に使う）。実物は HTTP で取るので差し替える */
const todaysCalendarListStub = {
    provide: TodaysCalendarListState,
    useValue: { todaysSpecialCalendarIds: signal(new Set(['sp-1'])) },
};

const deviceStorageStub = {
    provide: DeviceStorage,
    useValue: {
        getItem: () => Promise.resolve(null),
        setItem: () => Promise.resolve(),
        removeItem: () => Promise.resolve(),
    },
};

async function createTable(
    setup?: (store: InstanceType<typeof OperationRealTimeStore>) => void,
): Promise<ComponentFixture<OperationRealTimeOperationTableComponent>> {
    await TestBed.configureTestingModule({
        imports: [OperationRealTimeOperationTableComponent],
        providers: [
            deviceStorageStub,
            {
                provide: AgencyListState,
                useValue: { agencies: signal([]) },
            },
            todaysCalendarListStub,
        ],
    })
        .overrideComponent(OperationRealTimeOperationTableComponent, {
            set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
        })
        .compileComponents();

    setup?.(TestBed.inject(OperationRealTimeStore));
    const fixture = TestBed.createComponent(
        OperationRealTimeOperationTableComponent,
    );
    fixture.detectChanges();
    return fixture;
}

describe('OperationRealTimeOperationTableComponent（運用を取る前）', () => {
    it('空表示の代わりに、画面からヘッダーを引いた高さで骨組みを出す', async () => {
        const el: HTMLElement = (await createTable()).nativeElement;

        expect(el.querySelector('app-empty-state')).toBeNull();
        const placeholder = el.querySelector(
            '[data-testid="operation-table-placeholder"]',
        );
        expect(placeholder?.className).toContain('tw-h-[calc(100dvh-48px)]');
        expect(placeholder?.className).toContain('md:tw-h-[calc(100dvh-64px)]');
        expect(
            placeholder?.querySelector(
                'app-operation-real-time-skeleton-ledger',
            ),
        ).not.toBeNull();
    });
});

describe('OperationRealTimeOperationTableComponent（運用が 0 件）', () => {
    it('取った結果が 0 件なら、空表示を出す', async () => {
        const el: HTMLElement = (
            await createTable((store) => store.setOperations([]))
        ).nativeElement;

        expect(el.querySelector('app-empty-state')).not.toBeNull();
        expect(
            el.querySelector('[data-testid="operation-table-placeholder"]'),
        ).toBeNull();
    });
});

describe('OperationRealTimeOperationTableComponent', () => {
    let component: OperationRealTimeOperationTableComponent;
    let fixture: ComponentFixture<OperationRealTimeOperationTableComponent>;
    let store: InstanceType<typeof OperationRealTimeStore>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [OperationRealTimeOperationTableComponent],
            providers: [
                deviceStorageStub,
                {
                    provide: AgencyListState,
                    useValue: { agencies: signal([]) },
                },
                todaysCalendarListStub,
            ],
        })
            .overrideComponent(OperationRealTimeOperationTableComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        store = TestBed.inject(OperationRealTimeStore);
        store.setOperations([
            operation('12'),
            operation('100'),
            operation('51'),
        ]);
        store.setFormations([
            { formationId: 'f-10701', agencyId: 'sotetsu' },
            { formationId: 'f-5101', agencyId: 'tokyu' },
        ] as FormationDetailsDto[]);
        store.setOperationSightingTimeCrossSection('12', expecting('f-10701'));
        store.setOperationSightingTimeCrossSection('51', expecting('f-5101'));
        store.setSelectedAgencyIds([]);
        store.setSelectedGroupNames([]);

        fixture = TestBed.createComponent(
            OperationRealTimeOperationTableComponent,
        );
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    const numbers = () =>
        component.filteredOperations().map((o) => o.operationNumber);

    it('休車の 100 を除いた運用を出す', () => {
        expect(numbers()).toEqual(['12', '51']);
    });

    it('2 列は 1536px から（編成順の一覧とそろえる）', () => {
        const card = (fixture.nativeElement as HTMLElement).querySelector(
            'app-operation-real-time-operation-card',
        );
        const classes = card!.parentElement!.classList;

        expect(classes.contains('2xl:tw-grid-cols-2')).toBe(true);
        expect(classes.contains('xl:tw-grid-cols-2')).toBe(false);
    });

    it('今日の臨時のダイヤの id をカードへ渡す（現在位置の ◆ の判定用）', () => {
        expect([...component.specialCalendarIds()]).toEqual(['sp-1']);
    });

    it('運用群は運用番号で、会社は予想編成の所属会社で絞り込む', () => {
        store.setSelectedGroupNames(['5群']);
        expect(numbers()).toEqual(['51']);

        store.setSelectedGroupNames([]);
        store.setSelectedAgencyIds(['sotetsu']);
        expect(numbers()).toEqual(['12']);
    });

    it('limitToOperationNumbers を渡すと、その運用だけを出す。null なら絞らない', () => {
        fixture.componentRef.setInput(
            'limitToOperationNumbers',
            new Set(['51', '100']),
        );
        // 休車の 100 は、集合にあっても会社・群の絞りの前の段で除かれたまま出ない
        expect(numbers()).toEqual(['51']);

        fixture.componentRef.setInput(
            'limitToOperationNumbers',
            new Set(['12']),
        );
        expect(numbers()).toEqual(['12']);

        fixture.componentRef.setInput('limitToOperationNumbers', null);
        expect(numbers()).toEqual(['12', '51']);
    });

    it('運用番号で断面・履歴・現在位置を引き、無ければ空で返す', () => {
        const position = {} as OperationCurrentPositionDto;
        store.setCurrentPosition('12', position);

        expect(component.queryCurrentPositionByOperationNumber('12')()).toBe(
            position,
        );
        expect(
            component.queryTimeCrossSectionByOperationNumber('99')(),
        ).toBeUndefined();
        expect(component.queryHistoriesByOperationNumber('99')()).toEqual([]);
    });
});
