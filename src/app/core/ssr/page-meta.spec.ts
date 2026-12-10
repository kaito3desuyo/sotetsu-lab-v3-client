import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { environment } from 'src/environments/environment';
import { DEFAULT_DESCRIPTION, PageMeta } from './page-meta';

function meta(selector: string): string | null {
    return (
        TestBed.inject(DOCUMENT)
            .head.querySelector(`meta[${selector}]`)
            ?.getAttribute('content') ?? null
    );
}

function canonical(): string | null {
    return (
        TestBed.inject(DOCUMENT)
            .head.querySelector('link[rel="canonical"]')
            ?.getAttribute('href') ?? null
    );
}

describe('PageMeta', () => {
    let pageMeta: PageMeta;

    beforeEach(() => {
        TestBed.configureTestingModule({});
        pageMeta = TestBed.inject(PageMeta);
    });

    it('題名・説明・OGP をそろえて入れる', () => {
        pageMeta.set({
            title: '運用表',
            description: '運用表の説明',
            url: '/operation/table;calendar_id=x',
        });

        expect(TestBed.inject(DOCUMENT).title).toBe('運用表 - Sotetsu Lab. v3');
        expect(meta('name="description"')).toBe('運用表の説明');
        expect(meta('property="og:title"')).toBe('運用表 - Sotetsu Lab. v3');
        expect(meta('property="og:description"')).toBe('運用表の説明');
        expect(meta('property="og:url"')).toBe(
            `${environment.siteUrl}/operation/table;calendar_id=x`,
        );
        expect(meta('property="og:image"')).toBe(
            `${environment.siteUrl}/assets/icons/android-chrome-512x512.png`,
        );
        expect(meta('property="og:type"')).toBe('website');
        expect(meta('property="og:site_name"')).toBe('Sotetsu Lab. v3');
        expect(meta('name="twitter:card"')).toBe('summary');
    });

    it('noindex を渡すと robots を入れ、渡さなければ外す', () => {
        pageMeta.set({ url: '/a', noindex: true });
        expect(meta('name="robots"')).toBe('noindex');

        pageMeta.set({ url: '/a' });
        expect(meta('name="robots"')).toBeNull();

        pageMeta.set({ url: '/a', noindex: true });
        pageMeta.set({ url: '/a', noindex: false });
        expect(meta('name="robots"')).toBeNull();
    });

    it('題名が空ならサイト名だけ・説明が無ければサイトの説明', () => {
        pageMeta.set({});

        expect(TestBed.inject(DOCUMENT).title).toBe('Sotetsu Lab. v3');
        expect(meta('name="description"')).toBe(DEFAULT_DESCRIPTION);
    });

    it('URL を渡さなければ og:url と canonical を外す', () => {
        pageMeta.set({ url: '/a' });
        pageMeta.set({ title: 'x' });

        expect(meta('property="og:url"')).toBeNull();
        expect(canonical()).toBeNull();
    });

    it('canonical と og:url に、並びと重なりをそろえた自分の URL を入れる', () => {
        pageMeta.set({
            url: '/timetable/station;trip_direction=0;station_id=s1',
        });
        pageMeta.set({
            url: '/timetable/station;station_id=s2;trip_direction=0',
        });

        const expected = `${environment.siteUrl}/timetable/station;station_id=s2;trip_direction=0`;
        expect(canonical()).toBe(expected);
        expect(meta('property="og:url"')).toBe(expected);
        expect(
            TestBed.inject(DOCUMENT).head.querySelectorAll(
                'link[rel="canonical"]',
            ),
        ).toHaveLength(1);
    });

    it('setTitle は題名と og:title だけ替える', () => {
        pageMeta.set({ title: '運用表', description: '説明' });
        pageMeta.setTitle('運用表（2026/3/14改正 平日）');

        expect(TestBed.inject(DOCUMENT).title).toBe(
            '運用表（2026/3/14改正 平日） - Sotetsu Lab. v3',
        );
        expect(meta('property="og:title"')).toBe(
            '運用表（2026/3/14改正 平日） - Sotetsu Lab. v3',
        );
        expect(meta('name="description"')).toBe('説明');
    });

    it('同じページで set が再び呼ばれても、詳しい題名を残す', () => {
        pageMeta.set({ title: '運用表' });
        pageMeta.setTitle('運用表（X）');
        pageMeta.set({ title: '運用表' });

        expect(TestBed.inject(DOCUMENT).title).toBe(
            '運用表（X） - Sotetsu Lab. v3',
        );
        expect(meta('property="og:title"')).toBe(
            '運用表（X） - Sotetsu Lab. v3',
        );
    });

    it('別のページの set では詳しい題名を捨てる', () => {
        pageMeta.set({ title: '運用表' });
        pageMeta.setTitle('運用表（X）');
        pageMeta.set({ title: '駅別時刻表' });

        expect(TestBed.inject(DOCUMENT).title).toBe(
            '駅別時刻表 - Sotetsu Lab. v3',
        );

        pageMeta.set({ title: '運用表' });

        expect(TestBed.inject(DOCUMENT).title).toBe('運用表 - Sotetsu Lab. v3');
        expect(meta('property="og:title"')).toBe('運用表 - Sotetsu Lab. v3');
    });

    it('clearDetailedTitle は詳しい題名を捨て、ルート定義の題名に戻す', () => {
        pageMeta.set({ title: '運用表' });
        pageMeta.setTitle('見つかりません');
        pageMeta.clearDetailedTitle();

        expect(TestBed.inject(DOCUMENT).title).toBe('運用表 - Sotetsu Lab. v3');
        expect(meta('property="og:title"')).toBe('運用表 - Sotetsu Lab. v3');

        // 同じページの set でも、捨てた題名は戻らない
        pageMeta.set({ title: '運用表' });

        expect(TestBed.inject(DOCUMENT).title).toBe('運用表 - Sotetsu Lab. v3');
    });
});
