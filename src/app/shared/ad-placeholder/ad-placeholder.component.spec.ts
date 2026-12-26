import '@testing-library/jest-dom';
import { PLATFORM_ID, WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AdPlaceholderComponent } from './ad-placeholder.component';
import { AdsenseScriptLoader } from './adsense-script-loader';

describe('AdPlaceholderComponent', () => {
    let component: AdPlaceholderComponent;
    let fixture: ComponentFixture<AdPlaceholderComponent>;
    let events: Subject<unknown>;
    let loadSpy: jest.Mock;
    let failed: WritableSignal<boolean>;

    function setup(platform: 'browser' | 'server' = 'browser'): void {
        events = new Subject<unknown>();
        loadSpy = jest.fn();
        failed = signal(false);
        TestBed.configureTestingModule({
            imports: [AdPlaceholderComponent],
            providers: [
                { provide: PLATFORM_ID, useValue: platform },
                { provide: Router, useValue: { events, url: '/a;x=1' } },
                {
                    provide: AdsenseScriptLoader,
                    useValue: { load: loadSpy, failed },
                },
            ],
        });

        fixture = TestBed.createComponent(AdPlaceholderComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('adSlot', 12345);
    }

    // jsdom は clientHeight が常に 0 なので、箱の高さを与えてから描く
    function setBoxHeight(height: number): void {
        jest.spyOn(
            HTMLElement.prototype,
            'clientHeight',
            'get',
        ).mockReturnValue(height);
    }

    afterEach(() => jest.restoreAllMocks());

    async function render(): Promise<void> {
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    }

    function navigate(id: number, url: string): void {
        events.next(new NavigationEnd(id, url, url));
        fixture.detectChanges();
    }

    describe('ブラウザ', () => {
        beforeEach(() => {
            setup();
            setBoxHeight(100);
        });

        it('should create', async () => {
            await render();
            expect(component).toBeTruthy();
        });

        it('斜線パターンのプレースホルダに「広告」ラベルを表示する（98 G0-9）', async () => {
            await render();

            const text: string = fixture.nativeElement.textContent;
            expect(text).toContain('広告');
            expect(
                fixture.nativeElement.querySelector('.ad-placeholder-stripes'),
            ).toBeTruthy();
        });

        it('ブラウザでは描いたあとに ins を出し、スクリプトを読み込む', async () => {
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(
                fixture.nativeElement.querySelectorAll(
                    'ins[data-ad-slot="12345"]',
                ),
            ).toHaveLength(1);
            expect(loadSpy).toHaveBeenCalledTimes(1);
        });

        it('URL が変わる NavigationEnd で ins を作り直す', async () => {
            await render();
            const before = fixture.nativeElement.querySelector('ins');

            navigate(1, '/a;x=1');
            navigate(2, '/a;x=2');

            const after = fixture.nativeElement.querySelector('ins');
            expect(after).not.toBeNull();
            expect(after).not.toBe(before);
        });

        it('同じ URL への NavigationEnd では作り直さない', async () => {
            await render();
            const before = fixture.nativeElement.querySelector('ins');

            navigate(1, '/a;x=1');
            navigate(2, '/a;x=1');

            expect(fixture.nativeElement.querySelector('ins')).toBe(before);
        });

        it('描いた時点の箱の高さを app-adsense-unit の height に渡す', async () => {
            setBoxHeight(250);
            await render();

            const ins: HTMLElement = fixture.nativeElement.querySelector('ins');
            expect(ins).toHaveStyle({ height: '250px' });
        });

        it('app-adsense-unit が札より上に重なる（札の span に z-index は無い）', async () => {
            await render();

            const unit: HTMLElement =
                fixture.nativeElement.querySelector('app-adsense-unit');
            const label: HTMLElement =
                fixture.nativeElement.querySelector('span');
            expect(unit.className).toContain('tw-z-10');
            expect(label.className).not.toContain('tw-z-');
        });

        it('箱の高さが 0 のときは広告を描かず、スクリプトも読まない', async () => {
            setBoxHeight(0);
            await render();

            expect(fixture.nativeElement.querySelector('ins')).toBeNull();
            expect(loadSpy).not.toHaveBeenCalled();
        });

        it('スクリプトの読み込みに失敗したら枠を畳む', async () => {
            await render();
            const host: HTMLElement = fixture.nativeElement;
            expect(host).not.toHaveStyle({ display: 'none' });

            failed.set(true);
            fixture.detectChanges();

            expect(host).toHaveStyle({ display: 'none' });
        });

        async function setStatus(status: string): Promise<void> {
            fixture.nativeElement
                .querySelector('ins')
                .setAttribute('data-ad-status', status);
            await new Promise((r) => setTimeout(r));
            fixture.detectChanges();
        }

        function frame(): HTMLElement {
            return fixture.nativeElement.querySelector('[data-ad-frame]');
        }

        it('広告が届いたら斜線・縁・札を消して無地にする', async () => {
            await render();
            await setStatus('filled');

            expect(frame().className).not.toContain('ad-placeholder-stripes');
            expect(frame().className).toContain('ad-placeholder-filled');
            // 縁の 2px を高さに含めたまま（届いても枠の高さを変えない）
            expect(frame().className).toContain('tw-box-border');
            expect(fixture.nativeElement).not.toHaveTextContent('広告');
        });

        it('AdSense が空の枠を埋めたとき（unfill-optimized）も斜線・縁・札を消して無地にする', async () => {
            await render();
            await setStatus('unfill-optimized');

            expect(frame().className).not.toContain('ad-placeholder-stripes');
            expect(frame().className).toContain('ad-placeholder-filled');
            expect(fixture.nativeElement).not.toHaveTextContent('広告');
        });

        it('届かなかったとき（unfilled）は斜線と札のまま', async () => {
            await render();
            await setStatus('unfilled');

            expect(frame().className).toContain('ad-placeholder-stripes');
            expect(fixture.nativeElement).toHaveTextContent('広告');
        });

        it('URL が変わって取り直すときは斜線と札に戻す', async () => {
            await render();
            await setStatus('filled');

            navigate(1, '/a;x=2');

            expect(frame().className).toContain('ad-placeholder-stripes');
            expect(fixture.nativeElement).toHaveTextContent('広告');
        });

        it('size=tall で lg の高さのクラスを付ける', async () => {
            fixture.componentRef.setInput('size', 'tall');
            await render();

            const frame: HTMLElement = fixture.nativeElement.querySelector(
                '.ad-placeholder-stripes',
            );
            expect(frame.className).toContain('lg:tw-h-[252px]');
        });
    });

    describe('refreshOnNavigation=false', () => {
        beforeEach(() => {
            setup();
            setBoxHeight(100);
        });

        it('URL が変わっても作り直さない', async () => {
            fixture.componentRef.setInput('refreshOnNavigation', false);
            await render();
            const before = fixture.nativeElement.querySelector('ins');

            navigate(1, '/a;x=2');

            expect(fixture.nativeElement.querySelector('ins')).toBe(before);
        });
    });

    describe('サーバー', () => {
        beforeEach(() => setup('server'));

        it('サーバーでは縞の枠だけを描き、ins を出さない', async () => {
            fixture.detectChanges();
            await fixture.whenStable();

            expect(fixture.nativeElement.querySelector('ins')).toBeNull();
            expect(fixture.nativeElement).toHaveTextContent('広告');
        });
    });
});
