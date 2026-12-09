import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GoogleAnalyticsService } from 'src/app/core/services/google-analytics.service';
import { SUPPORT_URL } from 'src/app/core/support/support-link';
import { DashboardSupportCardComponent } from './dashboard-support-card.component';

describe('DashboardSupportCardComponent', () => {
    let fixture: ComponentFixture<DashboardSupportCardComponent>;
    let element: HTMLElement;
    let sendEvent: jest.Mock;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [DashboardSupportCardComponent],
            providers: [
                {
                    provide: GoogleAnalyticsService,
                    useValue: { sendEvent: jest.fn() },
                },
            ],
        }).compileComponents();

        sendEvent = TestBed.inject(GoogleAnalyticsService)
            .sendEvent as jest.Mock;
        fixture = TestBed.createComponent(DashboardSupportCardComponent);
        fixture.detectChanges();
        element = fixture.nativeElement as HTMLElement;
    });

    it('見出しと本文を出す', () => {
        expect(element.querySelector('h2')?.textContent?.trim()).toBe(
            'サイトを支援する',
        );
        expect(element.querySelector('p')?.textContent?.trim()).toBe(
            'Sotetsu Lab. のサーバー費用（月 約 7,000 円）は、pixivFANBOX でのご支援により賄っています。',
        );
    });

    it('リンクは新しいタブで SUPPORT_URL を開く', () => {
        const link = element.querySelector('a') as HTMLAnchorElement;
        expect(link.textContent?.trim()).toBe('pixivFANBOX で支援する');
        expect(link).toHaveAttribute('href', SUPPORT_URL);
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute(
            'rel',
            expect.stringContaining('noopener'),
        );
        expect(link).toHaveAttribute(
            'aria-label',
            'pixivFANBOX で支援する（新しいタブで開きます）',
        );
    });

    it('押すと support_link を placement: top で送る', () => {
        const link = element.querySelector('a') as HTMLAnchorElement;
        link.addEventListener('click', (e) => e.preventDefault());
        link.click();
        expect(sendEvent).toHaveBeenCalledWith('support_link', {
            placement: 'top',
        });
    });
});
