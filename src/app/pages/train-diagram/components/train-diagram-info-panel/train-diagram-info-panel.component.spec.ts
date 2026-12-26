import '@testing-library/jest-dom';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OperationPostDialogService } from 'src/app/shared/operation-post-dialog/operation-post-dialog.service';
import { TrainDiagramInfoPanelComponent } from './train-diagram-info-panel.component';

describe('TrainDiagramInfoPanelComponent', () => {
    const baseInfo = {
        tripId: 't1',
        tripNumber: '1234',
        tripClassName: '快速',
        tripClassColor: '#3f51b5',
        destinationName: '海老名',
        detailLink: ['/timetable', 'all-line', {}],
    };

    const open = jest.fn();
    let component: TrainDiagramInfoPanelComponent;
    let fixture: ComponentFixture<TrainDiagramInfoPanelComponent>;

    beforeEach(async () => {
        open.mockClear();
        await TestBed.configureTestingModule({
            imports: [TrainDiagramInfoPanelComponent],
            providers: [
                // リンクを押すテストで移り先が無いと落ちるので、何にでも合うルートを置く
                provideRouter([{ path: '**', children: [] }]),
                { provide: OperationPostDialogService, useValue: { open } },
            ],
        })
            .overrideComponent(TrainDiagramInfoPanelComponent, {
                set: { schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        fixture = TestBed.createComponent(TrainDiagramInfoPanelComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('info', baseInfo);
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('運用番号は運用群の色で「運用」の字を付けず、見ているダイヤの運用別時刻表へのリンクにする', () => {
        fixture.componentRef.setInput('calendarId', 'cal-1');
        fixture.componentRef.setInput('info', {
            ...baseInfo,
            operationNumber: '71',
            operationId: 'op-71',
        });
        fixture.detectChanges();
        const link: HTMLAnchorElement = fixture.nativeElement.querySelector(
            '[data-operation-number] a',
        );
        expect(link.textContent?.trim()).toBe('71');
        expect(link).toHaveAttribute(
            'href',
            '/timetable/operation;operation_number=71;calendar_id=cal-1',
        );
        // 色の値は問わず「付いている」ことだけを見る（toHaveStyle は特定の値しか比べられない）
        // eslint-disable-next-line jest-dom/prefer-to-have-style
        expect(link.style.backgroundColor).not.toBe('');
        expect(fixture.nativeElement).not.toHaveTextContent(/運用/);
    });

    it('臨時ダイヤ S を見ているときは、運用番号のリンクに special_id を付ける', () => {
        fixture.componentRef.setInput('calendarId', 'cal-1');
        fixture.componentRef.setInput('specialId', 'sp-1');
        fixture.componentRef.setInput('info', {
            ...baseInfo,
            operationNumber: '71',
            operationId: 'op-71',
        });
        fixture.detectChanges();
        const link: HTMLAnchorElement = fixture.nativeElement.querySelector(
            '[data-operation-number] a',
        );
        expect(link).toHaveAttribute(
            'href',
            '/timetable/operation;operation_number=71;calendar_id=cal-1;special_id=sp-1',
        );
    });

    it('編成番号は編成別時刻表へのリンクで、押したらパネルを閉じる', () => {
        fixture.componentRef.setInput('info', {
            ...baseInfo,
            formationNumber: '10701',
        });
        fixture.detectChanges();
        let closed = 0;
        component.closed.subscribe(() => closed++);

        const link = (fixture.nativeElement as HTMLElement).querySelector(
            'a[href*="/timetable/formation"]',
        ) as HTMLAnchorElement;
        expect(link).toHaveAttribute(
            'href',
            '/timetable/formation;formation_number=10701',
        );
        link.click();
        expect(closed).toBe(1);
    });

    it('全線時刻表へのリンクの字は「全線時刻表で見る ›」', () => {
        fixture.componentRef.setInput('info', baseInfo);
        fixture.detectChanges();
        expect(fixture.nativeElement).toHaveTextContent(/全線時刻表で見る ›/);
    });

    it('host は PC で右下に浮かぶカード、枠は tw-border-solid', () => {
        const host: HTMLElement = fixture.nativeElement;
        expect(host.className).toContain('lg:tw-w-[22rem]');
        expect(host.className).toContain('tw-border-solid');
    });

    it('Task 13: 自身の高さの変化を ResizeObserver 経由で heightChange に出す', async () => {
        let observerCallback:
            | ((entries: { contentRect: { height: number } }[]) => void)
            | undefined;
        const disconnect = jest.fn();
        const originalResizeObserver = (window as any).ResizeObserver;
        (window as any).ResizeObserver = jest
            .fn()
            .mockImplementation((callback) => {
                observerCallback = callback;
                return { observe: jest.fn(), disconnect };
            });

        const freshFixture = TestBed.createComponent(
            TrainDiagramInfoPanelComponent,
        );
        freshFixture.componentRef.setInput('info', baseInfo);
        freshFixture.detectChanges();
        await freshFixture.whenStable();

        const spy = jest.spyOn(
            freshFixture.componentInstance.heightChange,
            'emit',
        );
        observerCallback?.([{ contentRect: { height: 120 } }]);
        expect(spy).toHaveBeenCalledWith(120);

        freshFixture.destroy();
        expect(disconnect).toHaveBeenCalled();

        (window as any).ResizeObserver = originalResizeObserver;
    });

    describe('投稿ボタン', () => {
        const postButton = (): HTMLButtonElement | null =>
            fixture.nativeElement.querySelector(
                'button[aria-label="この運用で投稿"]',
            );

        it('canPost かつ運用番号ありで出る', () => {
            fixture.componentRef.setInput('info', {
                ...baseInfo,
                operationNumber: '43G',
            });
            fixture.componentRef.setInput('canPost', true);
            fixture.detectChanges();
            expect(postButton()).not.toBeNull();
        });

        it('canPost が false では出ない', () => {
            fixture.componentRef.setInput('info', {
                ...baseInfo,
                operationNumber: '43G',
            });
            fixture.detectChanges();
            expect(postButton()).toBeNull();
        });

        it('運用番号が無いと出ない', () => {
            fixture.componentRef.setInput('canPost', true);
            fixture.detectChanges();
            expect(postButton()).toBeNull();
        });

        it('押すと投稿ダイアログを開いて closed を出す', () => {
            fixture.componentRef.setInput('info', {
                ...baseInfo,
                operationNumber: '43G',
            });
            fixture.componentRef.setInput('canPost', true);
            fixture.detectChanges();
            const closed = jest.spyOn(component.closed, 'emit');
            postButton()?.click();
            expect(open).toHaveBeenCalledWith('train_diagram', {
                operationNumber: '43G',
            });
            expect(closed).toHaveBeenCalled();
        });
    });

    describe('同じ運用の前後の列車', () => {
        const buttons = (): HTMLButtonElement[] =>
            Array.from(
                fixture.nativeElement.querySelectorAll('[data-step-trip]'),
            );

        it('両方 null なら 2 つとも出さない', () => {
            expect(buttons()).toHaveLength(0);
        });

        it('false のボタンは disabled、true は押せる', () => {
            fixture.componentRef.setInput('prevTripAvailable', false);
            fixture.componentRef.setInput('nextTripAvailable', true);
            fixture.detectChanges();
            const [prev, next] = buttons();
            expect(prev).toHaveTextContent('前の列車');
            expect(next).toHaveTextContent('次の列車');
            expect(prev.disabled).toBe(true);
            expect(next.disabled).toBe(false);
        });

        it('押すと stepTrip に -1 / 1 を出す', () => {
            fixture.componentRef.setInput('prevTripAvailable', true);
            fixture.componentRef.setInput('nextTripAvailable', true);
            fixture.detectChanges();
            const emitted: (-1 | 1)[] = [];
            component.stepTrip.subscribe((v) => emitted.push(v));
            const [prev, next] = buttons();
            prev.click();
            next.click();
            expect(emitted).toEqual([-1, 1]);
        });
    });
});
