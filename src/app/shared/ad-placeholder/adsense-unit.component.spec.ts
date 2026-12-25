import '@testing-library/jest-dom';
import { ErrorHandler, PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdsenseUnitComponent } from './adsense-unit.component';

type AdsWindow = { adsbygoogle?: unknown };

describe('AdsenseUnitComponent', () => {
    let fixture: ComponentFixture<AdsenseUnitComponent>;

    const handleError = jest.fn();

    function setup(platform: 'browser' | 'server' = 'browser'): void {
        TestBed.configureTestingModule({
            imports: [AdsenseUnitComponent],
            providers: [
                { provide: PLATFORM_ID, useValue: platform },
                { provide: ErrorHandler, useValue: { handleError } },
            ],
        });
        fixture = TestBed.createComponent(AdsenseUnitComponent);
        fixture.componentRef.setInput('adSlot', 12345);
        fixture.componentRef.setInput('height', 100);
    }

    async function render(): Promise<void> {
        fixture.detectChanges();
        await fixture.whenStable();
    }

    afterEach(() => {
        handleError.mockClear();
        delete (window as unknown as AdsWindow).adsbygoogle;
    });

    it('ins に広告クライアントとユニットの ID を付ける', async () => {
        (window as unknown as AdsWindow).adsbygoogle = [];
        setup();
        await render();
        const ins = fixture.nativeElement.querySelector('ins.adsbygoogle');
        expect(ins).toHaveAttribute(
            'data-ad-client',
            'ca-pub-8923857677281403',
        );
        expect(ins).toHaveAttribute('data-ad-slot', '12345');
        expect(ins).not.toHaveAttribute('data-ad-format');
        expect(ins).not.toHaveAttribute('data-full-width-responsive');
        expect(ins).toHaveStyle({ width: '100%' });
        expect(ins).toHaveStyle({ height: '100px' });
    });

    it('描いたあとに adsbygoogle へ 1 回だけ push する', async () => {
        const ads: unknown[] = [];
        (window as unknown as AdsWindow).adsbygoogle = ads;
        setup();
        await render();
        expect(ads).toHaveLength(1);
        fixture.detectChanges();
        expect(ads).toHaveLength(1);
    });

    it('push が投げても部品は壊れない', async () => {
        (window as unknown as AdsWindow).adsbygoogle = {
            push: () => {
                throw new Error('blocked');
            },
        };
        setup();
        await expect(render()).resolves.toBeUndefined();
        expect(handleError).not.toHaveBeenCalled();
    });

    it('adsbygoogle が未定義なら配列を作って push する', async () => {
        delete (window as unknown as AdsWindow).adsbygoogle;
        setup();
        await render();
        expect((window as unknown as AdsWindow).adsbygoogle).toHaveLength(1);
    });

    it('サーバーでは push しない', async () => {
        const ads: unknown[] = [];
        (window as unknown as AdsWindow).adsbygoogle = ads;
        setup('server');
        await render();
        expect(ads).toHaveLength(0);
    });

    it('AdSense が ins に付けた data-ad-status を status で知らせる', async () => {
        (window as unknown as AdsWindow).adsbygoogle = [];
        setup();
        const statuses: string[] = [];
        fixture.componentInstance.status.subscribe((s) => statuses.push(s));
        await render();

        const ins: HTMLElement = fixture.nativeElement.querySelector('ins');
        ins.setAttribute('data-ad-status', 'filled');
        await new Promise((r) => setTimeout(r));

        expect(statuses).toEqual(['filled']);
    });
});
