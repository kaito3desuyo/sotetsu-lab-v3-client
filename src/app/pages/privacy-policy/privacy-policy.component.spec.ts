import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PageMeta } from 'src/app/core/ssr/page-meta';

import { PrivacyPolicyComponent } from './privacy-policy.component';

describe('PrivacyPolicyComponent', () => {
    let component: PrivacyPolicyComponent;
    let fixture: ComponentFixture<PrivacyPolicyComponent>;
    const pageMeta = { set: jest.fn() };

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [PrivacyPolicyComponent],
            providers: [{ provide: PageMeta, useValue: pageMeta }],
        }).compileComponents();
    });

    beforeEach(() => {
        fixture = TestBed.createComponent(PrivacyPolicyComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('題名・説明・URL を PageMeta に入れる', () => {
        expect(pageMeta.set).toHaveBeenCalledWith(
            expect.objectContaining({
                title: 'プライバシーポリシー',
                url: '/privacy-policy',
                description: expect.any(String),
            }),
        );
    });

    it('広告の配信の条があり、2 つの URL へのリンクを持つ', () => {
        const el: HTMLElement = fixture.nativeElement;
        const heading = Array.from(el.querySelectorAll('h3')).find((h) =>
            h.textContent?.includes('広告の配信'),
        );
        expect(heading).toBeTruthy();
        const hrefs = Array.from(el.querySelectorAll('a')).map((a) =>
            a.getAttribute('href'),
        );
        expect(hrefs).toContain(
            'https://policies.google.com/technologies/ads?hl=ja',
        );
        expect(hrefs).toContain('https://adssettings.google.com/');
    });
});
