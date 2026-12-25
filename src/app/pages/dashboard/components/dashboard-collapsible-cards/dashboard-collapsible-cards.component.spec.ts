import { Component } from '@angular/core';
import '@testing-library/jest-dom';
import { TestBed } from '@angular/core/testing';
import { LibraryListCardComponent } from 'src/app/shared/library-list-card/library-list-card.component';
import { OperationPostCardComponent } from 'src/app/shared/operation-post-card/operation-post-card.component';
import { OperationSearchCardComponent } from 'src/app/shared/operation-search-card/operation-search-card.component';
import { TimetableSearchCardComponent } from 'src/app/shared/timetable-search-card/timetable-search-card.component';
import { DashboardCollapsibleCardsComponent } from './dashboard-collapsible-cards.component';

@Component({ selector: 'app-operation-search-card', template: '' })
class StubOperationSearchCard {}
@Component({ selector: 'app-operation-post-card', template: '' })
class StubOperationPostCard {}
@Component({ selector: 'app-timetable-search-card', template: '' })
class StubTimetableSearchCard {}
@Component({ selector: 'app-library-list-card', template: '' })
class StubLibraryListCard {}

describe('DashboardCollapsibleCardsComponent', () => {
    function render(): HTMLElement {
        TestBed.configureTestingModule({
            imports: [DashboardCollapsibleCardsComponent],
        }).overrideComponent(DashboardCollapsibleCardsComponent, {
            remove: {
                imports: [
                    OperationSearchCardComponent,
                    OperationPostCardComponent,
                    TimetableSearchCardComponent,
                    LibraryListCardComponent,
                ],
            },
            add: {
                imports: [
                    StubOperationSearchCard,
                    StubOperationPostCard,
                    StubTimetableSearchCard,
                    StubLibraryListCard,
                ],
            },
        });
        const fixture = TestBed.createComponent(
            DashboardCollapsibleCardsComponent,
        );
        fixture.detectChanges();
        return fixture.nativeElement;
    }

    it('「時刻表を投稿する」のパネルは無い（管理の「列車の追加」へ移した）', () => {
        const element = render();
        expect(element).not.toHaveTextContent('時刻表を投稿する');
        expect(element.querySelector('app-timetable-post-card')).toBeNull();
    });

    it('ほかのパネルは残る', () => {
        const titles = Array.from(
            render().querySelectorAll('mat-panel-title'),
            (t) => t.textContent?.trim(),
        );
        expect(titles).toEqual([
            '運用情報を検索する',
            '運用情報を投稿する',
            '時刻表を検索する',
            'ライブラリ',
            'このサイトは？',
        ]);
    });
});
