import { Injectable } from '@angular/core';
import { DateFnsAdapter } from '@angular/material-date-fns-adapter';

/** 日付ピッカーの日の名前を「1」〜「31」の数字にする（既定は ja ロケールの「1日」） */
@Injectable()
export class CustomDateFnsAdapter extends DateFnsAdapter {
    override getDateNames(): string[] {
        return [...Array(31).keys()].map((i) => String(i + 1));
    }
}
