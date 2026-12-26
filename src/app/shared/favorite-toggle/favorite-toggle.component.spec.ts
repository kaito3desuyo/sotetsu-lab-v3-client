import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NotificationService } from 'src/app/core/services/notification.service';
import { DeviceStorage } from 'src/app/core/storage/device-storage';
import {
    FavoritesState,
    MAX_FAVORITES,
} from 'src/app/global-states/favorites.state';
import { FavoriteToggleComponent } from './favorite-toggle.component';

describe('FavoriteToggleComponent', () => {
    let fixture: ComponentFixture<FavoriteToggleComponent>;
    let state: InstanceType<typeof FavoritesState>;
    const open = jest.fn();

    const button = (): HTMLButtonElement | null =>
        fixture.nativeElement.querySelector('button');

    beforeEach(async () => {
        open.mockReset();
        TestBed.configureTestingModule({
            imports: [FavoriteToggleComponent],
            providers: [
                { provide: PLATFORM_ID, useValue: 'browser' },
                {
                    provide: DeviceStorage,
                    useValue: {
                        getItem: jest.fn().mockResolvedValue(null),
                        setItem: jest.fn().mockResolvedValue(undefined),
                    },
                },
                { provide: NotificationService, useValue: { open } },
            ],
        });
        state = TestBed.inject(FavoritesState);
        await Promise.resolve();
        await Promise.resolve();
        fixture = TestBed.createComponent(FavoriteToggleComponent);
        fixture.componentRef.setInput('kind', 'formation');
        fixture.componentRef.setInput('number', '10707');
        fixture.detectChanges();
    });

    it('押すと入り、もう一度押すと外れる', () => {
        // ラベルは固定し、状態は aria-pressed だけで伝える（切り替えボタンの作法）
        expect(button()?.getAttribute('aria-pressed')).toBe('false');
        expect(button()?.getAttribute('aria-label')).toBe('お気に入り');
        expect(button()?.textContent).toContain('star_border');
        expect(button()?.classList).toContain('!tw-text-muted');

        button()?.click();
        fixture.detectChanges();

        expect(state.has('formation', '10707')).toBe(true);
        expect(button()?.getAttribute('aria-pressed')).toBe('true');
        // 紙の上のオレンジの印は accent-deep（docs/design.md）。
        // mat-icon-button の color が後から勝つので important を付ける（ほかのアイコンボタンと同じ）
        expect(button()?.classList).toContain('!tw-text-accent-deep');
        expect(button()?.getAttribute('aria-label')).toBe('お気に入り');
        expect(button()?.textContent?.trim()).toBe('star');

        button()?.click();
        fixture.detectChanges();

        expect(state.has('formation', '10707')).toBe(false);
    });

    it(`上限の ${MAX_FAVORITES} 件なら入れずに知らせる`, () => {
        for (let i = 0; i < MAX_FAVORITES; i++) {
            state.toggle({ kind: 'operation', number: `${i}` });
        }
        button()?.click();

        expect(state.has('formation', '10707')).toBe(false);
        expect(open).toHaveBeenCalledWith(
            `お気に入りに追加できるのは ${MAX_FAVORITES} 件までです`,
            'OK',
        );
    });

    it('番号が無ければ何も描かない', () => {
        fixture.componentRef.setInput('number', null);
        fixture.detectChanges();

        expect(button()).toBeNull();
    });
});

describe('FavoriteToggleComponent（保存の読み込み前）', () => {
    it('読み込みが済むまで押せない', () => {
        TestBed.configureTestingModule({
            imports: [FavoriteToggleComponent],
            providers: [
                { provide: PLATFORM_ID, useValue: 'browser' },
                {
                    provide: DeviceStorage,
                    // 読み込みが終わらない
                    useValue: {
                        getItem: () => new Promise(() => undefined),
                        setItem: jest.fn(),
                    },
                },
                { provide: NotificationService, useValue: { open: jest.fn() } },
            ],
        });
        const fixture = TestBed.createComponent(FavoriteToggleComponent);
        fixture.componentRef.setInput('kind', 'operation');
        fixture.componentRef.setInput('number', '16K');
        fixture.detectChanges();

        const button = fixture.nativeElement.querySelector(
            'button',
        ) as HTMLButtonElement;
        expect(button.disabled).toBe(true);

        // hydration 前の押下の再生など、disabled を通らずに呼ばれても入れない
        (fixture.componentInstance as unknown as { toggle(): void }).toggle();
        expect(TestBed.inject(FavoritesState).items()).toEqual([]);
    });
});

describe('FavoriteToggleComponent（サーバー）', () => {
    it('サーバーでは押せない形で描く（CDN の HTML に押せる星を焼き込まない）', () => {
        TestBed.configureTestingModule({
            imports: [FavoriteToggleComponent],
            providers: [
                { provide: PLATFORM_ID, useValue: 'server' },
                { provide: NotificationService, useValue: { open: jest.fn() } },
            ],
        });
        const fixture = TestBed.createComponent(FavoriteToggleComponent);
        fixture.componentRef.setInput('kind', 'formation');
        fixture.componentRef.setInput('number', '10707');
        fixture.detectChanges();

        expect(TestBed.inject(FavoritesState).settingsReady()).toBe(true);
        expect(
            (fixture.nativeElement.querySelector('button') as HTMLButtonElement)
                .disabled,
        ).toBe(true);
    });
});
