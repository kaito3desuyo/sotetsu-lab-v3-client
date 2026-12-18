import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
    ActivatedRoute,
    convertToParamMap,
    provideRouter,
    Router,
} from '@angular/router';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { FormationService } from 'src/app/libs/formation/usecase/formation.service';
import { AdminFormationModificationsComponent } from './admin-formation-modifications.component';
import { AdminFormationModificationsService } from './services/admin-formation-modifications.service';
import { AdminFormationModificationsStore } from './stores/admin-formation-modifications.store';

const mod = (
    modifiedOn: string | null,
    kind: string,
    value: string | null,
    description: string | null = null,
) => ({ modifiedOn, kind, value, description });

const car = (
    carNumber: number,
    vehicleId: string,
    vehicleNumber: string,
    modifications: ReturnType<typeof mod>[],
) => ({ carNumber, vehicleId, vehicle: { vehicleNumber, modifications } });

const ROWS = [
    {
        formationId: 'f1',
        formationNumber: '10701',
        agencyId: 's',
        agency: { agencyName: '相鉄' },
        vehicleType: '10000',
        startDate: '2020-01-01',
        endDate: null,
        vehicleFormations: [
            car(1, 'v1', '10701', [
                mod(null, 'livery', 'sotetsu-10000-ynb'),
                mod('2024-06-10', 'platform-door', null, '対応'),
            ]),
            car(2, 'v2', '10702', [mod(null, 'livery', 'sotetsu-10000-ynb')]),
        ],
    },
    {
        formationId: 'f0',
        formationNumber: '10701',
        agencyId: 's',
        vehicleType: '10000',
        startDate: null,
        endDate: '2019-12-31',
        vehicleFormations: [car(1, 'v1', '10701', [])],
    },
];

/** 保存の返り値。PUT の返り値は agency を持たない */
const { agency: _agency, ...ROW0_WITHOUT_AGENCY } = ROWS[0];
const SAVED = {
    ...ROW0_WITHOUT_AGENCY,
    vehicleFormations: [
        car(1, 'v1', '10701', [
            mod('2024-06-10', 'platform-door', null, '対応'),
        ]),
        car(2, 'v2', '10702', []),
    ],
};

function setup(
    options: {
        params?: Record<string, string>;
        rows?: unknown[];
        replace?: () => Observable<unknown>;
    } = {},
) {
    const paramMap$ = new BehaviorSubject(
        convertToParamMap(
            options.params ?? { formation_number: '10701', formation_id: 'f1' },
        ),
    );
    const open = jest.fn();
    const formationApi = {
        findManyByFormationNumber: jest.fn(() => of(options.rows ?? ROWS)),
        replaceModifications: jest.fn(options.replace ?? (() => of(SAVED))),
    };
    TestBed.configureTestingModule({
        imports: [AdminFormationModificationsComponent],
        providers: [
            provideRouter([]),
            { provide: ActivatedRoute, useValue: { paramMap: paramMap$ } },
            { provide: FormationService, useValue: formationApi },
            { provide: NotificationService, useValue: { open } },
        ],
    });
    TestBed.overrideComponent(AdminFormationModificationsComponent, {
        add: { providers: [AdminFormationModificationsService] },
    });
    const navigate = jest
        .spyOn(TestBed.inject(Router), 'navigate')
        .mockResolvedValue(true);
    const fixture = TestBed.createComponent(
        AdminFormationModificationsComponent,
    );
    fixture.detectChanges();
    return {
        fixture,
        formationApi,
        open,
        navigate,
        paramMap$,
        store: TestBed.inject(AdminFormationModificationsStore),
    };
}

const el = (f: ComponentFixture<unknown>): HTMLElement => f.nativeElement;
const q = (f: ComponentFixture<unknown>, selector: string) =>
    el(f).querySelector<HTMLElement>(selector);
const qa = (f: ComponentFixture<unknown>, selector: string) =>
    Array.from(el(f).querySelectorAll<HTMLElement>(selector));
const saveButton = (f: ComponentFixture<unknown>) =>
    q(f, '[data-testid="save-button"] button') as HTMLButtonElement;

/** 先頭の行（2024-06-10 のホームドア対応）を消す */
const deleteFirst = (f: ComponentFixture<unknown>) => {
    qa(f, '[data-testid="delete-button"]')[0].click();
    f.detectChanges();
};

describe('AdminFormationModificationsComponent', () => {
    it('選んだ行の車両の記録を出す', () => {
        const { fixture, formationApi } = setup();

        expect(formationApi.findManyByFormationNumber).toHaveBeenCalledWith({
            formationNumber: '10701',
            include: 'vehicleFormations.vehicle.modifications,agency',
        });
        expect(qa(fixture, '[data-testid="edit-row"]')).toHaveLength(2);
        expect(el(fixture)).toHaveTextContent(/新製時/);
        expect(q(fixture, '[data-testid="edit-summary"]')).toHaveTextContent(
            /10701\s*10000・相鉄/,
        );
    });

    it.each([
        [
            'formation_id が番号の行に無い',
            { formation_number: '10701', formation_id: 'zzz' },
            ROWS,
        ],
        ['番号の行が 0 件', { formation_number: '10701' }, []],
    ])(
        '%s ときは見つからない表示にし、保存ボタンを出さない',
        (_n, params, rows) => {
            const { fixture } = setup({ params, rows });

            expect(q(fixture, '[data-testid="not-found"]')).not.toBeNull();
            expect(el(fixture)).toHaveTextContent(
                /指定された編成の記録が見つかりません/,
            );
            expect(q(fixture, '[data-testid="save-button"]')).toBeNull();
        },
    );

    it('カードの上に説明文を出し、記録を追加はカードの右上の期間の左に置く', () => {
        const { fixture } = setup();

        const main = q(fixture, 'main') as HTMLElement;
        const note = main.firstElementChild as HTMLElement;
        expect(note.tagName).toBe('P');
        expect(note.className).toContain('tw-text-muted');
        expect(note).toHaveTextContent(/改造の記録を追加・修正/);
        const add = q(fixture, '[data-testid="add-button"]') as HTMLElement;
        const period = q(
            fixture,
            '[data-testid="period-select"]',
        ) as HTMLElement;
        const header = add.closest('[data-testid="edit-header"]');
        expect(header).not.toBeNull();
        expect(header?.contains(period)).toBe(true);
        expect(
            add.compareDocumentPosition(period) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
    });

    it('変更が無いうちは保存できない', () => {
        const { fixture } = setup();

        expect(saveButton(fixture).disabled).toBe(true);
    });

    it('フォームを開いている間は保存できず、閉じると保存できる', () => {
        const { fixture } = setup();

        deleteFirst(fixture);
        expect(saveButton(fixture).disabled).toBe(false);
        (
            q(fixture, '[data-testid="add-button"] button') as HTMLElement
        ).click();
        fixture.detectChanges();
        expect(saveButton(fixture).disabled).toBe(true);

        const cancel = el(fixture).querySelector(
            '[data-testid="modification-form"] app-button button',
        ) as HTMLElement;
        cancel.click();
        fixture.detectChanges();
        expect(saveButton(fixture).disabled).toBe(false);
    });

    it('反映していない入力がフォームに残っていると、離れる前の確認の対象になる', () => {
        const { fixture } = setup();
        const component = fixture.componentInstance;
        expect(component.hasUnsavedChanges()).toBe(false);

        (
            q(fixture, '[data-testid="add-button"] button') as HTMLElement
        ).click();
        fixture.detectChanges();
        expect(component.hasUnsavedChanges()).toBe(false);

        const input = q(
            fixture,
            '[data-testid="form-description"]',
        ) as HTMLInputElement;
        input.value = '途中';
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(component.hasUnsavedChanges()).toBe(true);
    });

    it.each([
        // FormationDtoBuilder は agency が無くても agency: undefined のキーを出す
        ['agency: undefined のキーを持つ', { ...SAVED, agency: undefined }],
        ['agency のキーを持たない', SAVED],
    ])(
        '行を消して保存すると、expandToRecords の結果が渡り、返った行で描き直す（返り値が %s）',
        (_n, saved) => {
            const { fixture, formationApi, open, store } = setup({
                replace: () => of(saved),
            });

            deleteFirst(fixture);
            expect(store.dirty()).toBe(true);
            saveButton(fixture).click();
            fixture.detectChanges();

            expect(formationApi.replaceModifications).toHaveBeenCalledTimes(1);
            expect(formationApi.replaceModifications).toHaveBeenCalledWith({
                formationId: 'f1',
                records: [
                    ...['v1', 'v2'].map((vehicleId) => ({
                        vehicleId,
                        modifiedOn: null,
                        kind: 'livery',
                        value: 'sotetsu-10000-ynb',
                        description: null,
                    })),
                ],
            });
            expect(open).toHaveBeenCalledWith('改造の記録を保存しました', 'OK');
            expect(store.dirty()).toBe(false);
            const rows = qa(fixture, '[data-testid="edit-row"]');
            expect(rows).toHaveLength(1);
            expect(rows[0]).toHaveTextContent(/2024\/6\/10/);
            expect(rows[0]).toHaveTextContent(/ホームドア対応/);
            expect(el(fixture)).not.toHaveTextContent(/新製時/);
            expect(
                formationApi.findManyByFormationNumber,
            ).toHaveBeenCalledTimes(1);
            // 返り値に agency が無くても、会社名は残る
            expect(
                q(fixture, '[data-testid="edit-summary"]'),
            ).toHaveTextContent(/10701\s*10000・相鉄/);
        },
    );

    it('保存の最中にもう一度押しても、2 回目は送らない', () => {
        const pending = new Subject<unknown>();
        const { fixture, formationApi, store } = setup({
            replace: () => pending,
        });

        deleteFirst(fixture);
        saveButton(fixture).click();
        fixture.detectChanges();
        expect(store.saving()).toBe(true);
        (fixture.componentInstance as unknown as { save(): void }).save();

        expect(formationApi.replaceModifications).toHaveBeenCalledTimes(1);
        pending.next(SAVED);
        pending.complete();
        expect(store.saving()).toBe(false);
    });

    it('保存の最中は、追加・編集・削除とフォームを操作できない', () => {
        const { fixture, store } = setup({ replace: () => new Subject() });

        qa(fixture, '[data-testid="edit-button"]')[1].click();
        fixture.detectChanges();
        deleteFirst(fixture);
        // フォームを開いている間はボタンが押せないので、保存の最中の状態は直接作る
        (fixture.componentInstance as unknown as { save(): void }).save();
        fixture.detectChanges();

        expect(store.saving()).toBe(true);
        const disabled = (selector: string): boolean[] =>
            qa(fixture, selector).map((b) => (b as HTMLButtonElement).disabled);
        expect(disabled('[data-testid="edit-button"]')).toEqual([true]);
        expect(disabled('[data-testid="delete-button"]')).toEqual([true]);
        const form = q(fixture, '[data-testid="modification-form"]');
        expect(form).not.toBeNull();
        const formButtons = Array.from(
            form!.querySelectorAll('app-button button'),
        );
        expect(formButtons).toHaveLength(2);
        expect(
            formButtons.every((b) => (b as HTMLButtonElement).disabled),
        ).toBe(true);
        const rowsBefore = store.editRows();
        qa(fixture, '[data-testid="delete-button"]')[0].click();
        expect(store.editRows()).toBe(rowsBefore);
    });

    it.each([
        [422, '入力内容に誤りがあります。日付と種類を確認してください'],
        [403, '改造の記録を編集する権限がありません'],
        [500, '保存できませんでした。通信状態を確認して、再度保存してください'],
    ])('保存が %s なら文言を分けて通知し、変更は残す', (status, message) => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const { fixture, open, store } = setup({
            replace: () => throwError(() => new HttpErrorResponse({ status })),
        });

        deleteFirst(fixture);
        saveButton(fixture).click();

        expect(open).toHaveBeenCalledWith(message, 'OK');
        expect(store.dirty()).toBe(true);
        expect(store.editRows()).toHaveLength(1);
        expect(store.saving()).toBe(false);
    });

    it('期間を切り替えると URL の formation_id が変わる', () => {
        const { fixture, navigate } = setup();

        (
            fixture.componentInstance as unknown as {
                onPeriodChange(id: string): void;
            }
        ).onPeriodChange('f0');

        expect(navigate).toHaveBeenCalledWith([
            '/admin/formation-modifications',
            { formation_number: '10701', formation_id: 'f0' },
        ]);
    });

    it('記録を追加すると、新しい順の位置に入って保存の対象になる', () => {
        const { fixture, store } = setup();

        q(fixture, 'app-button button')!.click();
        fixture.detectChanges();
        expect(q(fixture, '[data-testid="modification-form"]')).not.toBeNull();
        const kind = fixture.componentInstance as unknown as {
            applyForm(d: unknown): void;
        };
        kind.applyForm({
            modifiedOn: '2023-02-01',
            kind: 'renewal',
            value: null,
            description: '車内',
            vehicles: 'all',
        });
        fixture.detectChanges();

        expect(store.editRows().map((r) => r.modifiedOn)).toEqual([
            '2024-06-10',
            '2023-02-01',
            null,
        ]);
        expect(store.dirty()).toBe(true);
    });

    describe('beforeunload', () => {
        it('変更があるときだけ preventDefault する', () => {
            const { fixture } = setup();
            const clean = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(clean);
            expect(clean.defaultPrevented).toBe(false);

            deleteFirst(fixture);
            const dirty = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(dirty);
            expect(dirty.defaultPrevented).toBe(true);
        });
    });

    it('サーバーでは取得しない', () => {
        TestBed.configureTestingModule({
            providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
        });
        const { formationApi } = setup();

        expect(formationApi.findManyByFormationNumber).not.toHaveBeenCalled();
    });
});
