import '@testing-library/jest-dom';
import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdsenseUnitComponent } from './adsense-unit.component';

type AdsWindow = { adsbygoogle?: unknown };

describe('AdsenseUnitComponent', () => {
    let fixture: ComponentFixture<AdsenseUnitComponent>;

    function setup(platform: 'browser' | 'server' = 'browser'): void {
        TestBed.configureTestingModule({
            imports: [AdsenseUnitComponent],
            providers: [{ provide: PLATFORM_ID, useValue: platform }],
        });
        fixture = TestBed.createComponent(AdsenseUnitComponent);
        fixture.componentRef.setInput('adSlot', 12345);
    }

    async function render(): Promise<void> {
        fixture.detectChanges();
        await fixture.whenStable();
    }

    afterEach(() => {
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
        expect(ins).toHaveAttribute('data-ad-format', 'auto');
        expect(ins).toHaveAttribute('data-full-width-responsive', 'false');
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
    });

    it('サーバーでは push しない', async () => {
        const ads: unknown[] = [];
        (window as unknown as AdsWindow).adsbygoogle = ads;
        setup('server');
        await render();
        expect(ads).toHaveLength(0);
    });
});
