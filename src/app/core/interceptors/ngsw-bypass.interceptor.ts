import {
    HttpEvent,
    HttpHandler,
    HttpInterceptor,
    HttpRequest,
} from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

/**
 * キャッシュを使わない取得を Service Worker に素通しさせる係（ADR-0002・ADR-0015・ADR-0029）。
 * 対象は `cache: 'reload'`（書き込み後の 1 時間に `QueryInvalidator.requestCache` が返す値と、
 * PUT の前の読み直し）と `cache: 'no-store'`（管理の画面の一覧）。
 * worker はどちらの `cache` も守らず、保存した応答を返しうる。`ngsw-bypass` ヘッダーがあれば
 * worker は何もせずネットワークへ送る。取得側（query）を変えずここでまとめて付ける。
 * データの API（/v3/）だけに付ける（同じ要求に余計なヘッダーを付けると別オリジンでは
 * preflight が増える）。
 */
@Injectable()
export class NgswBypassInterceptor implements HttpInterceptor {
    intercept(
        request: HttpRequest<unknown>,
        next: HttpHandler,
    ): Observable<HttpEvent<unknown>> {
        if (
            (request.cache === 'reload' || request.cache === 'no-store') &&
            request.url.startsWith(`${environment.apiUrl}/v3/`)
        ) {
            return next.handle(
                request.clone({ setHeaders: { 'ngsw-bypass': 'true' } }),
            );
        }
        return next.handle(request);
    }
}
