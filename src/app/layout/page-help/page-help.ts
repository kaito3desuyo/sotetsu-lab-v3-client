/**
 * ヘッダーの「?」で開く「このページの見方」の文（M25）。
 * ルートの data は増やさず、URL のパスの型から引く。
 */
export interface PageHelp {
    lines: string[];
}

/** サイトの一言説明。表に無いページ（ログイン・メンテナンス・404 など）で出し、トップの説明の 1 行目にも置く */
export const SITE_INTRO =
    '相鉄線のどの列車にどの編成が充当されているかを、利用者から寄せられた目撃情報をもとに記録している非公式のサイトです。';

/** ヘルプのシートの見出し（シートの名前としても使う） */
export function helpHeading(pageTitle: string): string {
    return pageTitle ? `${pageTitle}の見方` : 'Sotetsu Lab. の見方';
}

const TIMETABLE_EDIT: PageHelp = {
    lines: [
        '上部の帯でダイヤと上り・下りを指定してから、列車を入力します。編集ではダイヤも向きも変更できません。コピーでは追加先のダイヤを選択できますが、向きはコピー元の列車と同じになります。',
        '保存には編集の権限が必要です。',
    ],
};

const MODERATION_USER: PageHelp = {
    lines: [
        'この投稿者の目撃情報を選択して、まとめて無効にできます。',
        '投稿者を BAN できるのは manager 権限を持つ利用者のみで、BAN された利用者は投稿できなくなります。',
    ],
};

const REGULAR_TIMETABLE_DETAIL: PageHelp = {
    lines: [
        '運用番号は、改行・空白・カンマ・読点で区切って貼り付けると、まとめて追加できます。既にある番号は追加されません。',
        '列車か目撃情報が残っている運用は削除できません。',
        '「前のダイヤとの違い」では、前の改正から追加・削除された運用を確認できます。',
    ],
};

const REVISION_COMPARISON: PageHelp = {
    lines: [
        '前のダイヤと時刻が同じ列車を、打ち直さずに新しいダイヤへ入力できます。運用番号は引き継がれないので、列車ごとに選択してください。',
        '列車番号が変わった列車は、入力済みでも「未入力」と表示されます。',
    ],
};

/** パスの型 → 説明。キーは toHelpPath を通した形 */
export const PAGE_HELP_TABLE: Readonly<Record<string, PageHelp>> = {
    '/': {
        lines: [
            SITE_INTRO,
            '「最新の目撃情報」には、直近に目撃された編成とその運用番号が表示されます。',
        ],
    },
    '/timetable/all-line': {
        lines: [
            '縦の 1 列が 1 本の列車で、上から列車番号・運用番号・種別、その下に各駅の時刻が並びます。運用番号からは、その運用の行路図を開けます。',
        ],
    },
    '/timetable/station': {
        lines: [
            '時刻（分）の下が運用番号と充当されている編成、右が種別・列車番号・行先です。',
        ],
    },
    '/timetable/formation': {
        lines: [
            '編成が 1 日に充当される列車と各駅の時刻を確認できます。駅を指定すると、その駅を通る列車のみに絞り込めます。',
            '「?」が付いた運用番号は推測です。',
        ],
    },
    '/timetable/operation': {
        lines: [
            '運用が 1 日に受け持つ列車と各駅の時刻を確認できます。「ダイヤで見る」では日付を決めずに列車の並びを調べられますが、編成と目撃情報は表示されません。',
            '「?」が付いた編成番号は推測です。途中で編成が差し替えられた場合は、その箇所に「… に差し替え」の行が入ります。',
        ],
    },
    '/admin/timetable/add': TIMETABLE_EDIT,
    '/admin/timetable/update': TIMETABLE_EDIT,
    '/admin/timetable/copy': TIMETABLE_EDIT,
    '/train-diagram': {
        lines: [
            '横が時刻、縦が駅で、1 本の線が 1 本の列車です。線が急なほど速く、水平な箇所は駅に停車しています。色は種別を表します。',
        ],
    },
    '/train-location': {
        lines: [
            'ダイヤどおりに運行した場合の位置を表示しているため、実際の遅れは反映されていません。',
            '列車のカードからは全線時刻表、運用番号からは行路図を開けます。駅名を選択すると、その駅に次に到着する列車が表示されます。',
        ],
    },
    '/operation/real-time': {
        lines: [
            '太字の編成番号は今日、下線は昨日の目撃情報で、「10706?」のように「?」が付いているものは順送りなどからの推測です。',
            '時刻は、今日の目撃・更新が赤字、昨日が緑字です。',
        ],
    },
    '/operation/past-time': {
        lines: [
            '行が編成、列が日付で、マスにはその日に充当された運用番号が受け持った順に並びます。「?」が付いた運用番号は、同じ日の引き継ぎからの推測です。',
            '一度に表示できるのは 30 日分までです。',
        ],
    },
    '/operation/table': {
        lines: [
            '1 行が 1 つの運用で、○ が出庫、△ が入庫です。',
            'ダイヤの欄で臨時ダイヤを選択すると、その運転日の運用と列車が表示され、臨時列車には ◆ が付きます。',
        ],
    },
    '/operation/route-diagram': {
        lines: [
            '1 つの運用が 1 日に受け持つ列車を、出庫（○）から入庫（△）まで順に描いています。直通先の駅も含みます。',
            'ダイヤの欄で臨時ダイヤを選択すると、その運転日の行路図が表示され、臨時列車には ◆ が付きます。',
        ],
    },
    '/records/formation': {
        lines: [
            '目撃情報のある日を選択すると、その日の編成別時刻表を開けます。「?」が付いた運用番号は、同じ日の引き継ぎからの推測です。',
        ],
    },
    '/records/operation': {
        lines: [
            '目撃情報のある日を選択すると、その日の運用別時刻表を開けます。「?」が付いた編成番号は、同じ日の引き継ぎからの推測です。',
            '平日ダイヤの日も土休日ダイヤの日も同じカレンダーに並べていて、その日のダイヤにこの運用番号が無い日はマスが薄くなります。',
        ],
    },
    '/library/vehicle': {
        lines: [
            '形式ごとの編成の本数と両数、各編成の車両番号を確認できます。目撃情報を投稿するときに、編成番号の確認にも使えます。',
        ],
    },
    '/my-page': {
        lines: [
            'これまでに投稿した目撃情報と、それぞれに裏付けがあるかを確認できます。件数に含まれるのは、2026/10/24 以降にログインして投稿したものです。',
        ],
    },
    '/admin/trips': {
        lines: [
            'ダイヤと方向を選択すると、列車が始発の時刻順に並びます。上部の帯を開くと、列車番号・種別・停車駅などで絞り込めます。',
            'グループの画面では、始発駅に 15 分以内に着く列車と、終着駅を 15 分以内に出る列車が、追加する候補として表示されます。',
            '臨時ダイヤの列車は定期ダイヤの一覧に含まれないため、臨時ダイヤを選択して確認してください。',
            'このページは、編集の権限を持つ利用者が使用できます。',
        ],
    },
    '/admin/regular-timetable': {
        lines: [
            '改正の作成と、「⋮」からの日の変更・取り消しは、manager 権限を持つ利用者のみが行えます。改正を作成するときは、運用番号と祝日を前のダイヤから写せます。',
        ],
    },
    '/admin/holidays': {
        lines: [
            '「祝日を追加」には、内閣府の CSV にある「2027/11/23,勤労感謝の日」の形式の行をそのまま貼り付けられます。追加した祝日は、平日ダイヤと土休日ダイヤの両方に登録されます。',
            '片方のダイヤのみに登録されている日は、「⋮」の「そろえる」で両方に登録できます。登録が逆の日は、削除してから追加し直してください。',
            'このページは、manager 権限を持つ利用者のみが使用できます。',
        ],
    },
    '/admin/special-timetable': {
        lines: [
            '臨時ダイヤは、臨時列車や特定の日のみ変更される運用を入力するためのダイヤです。入力の手順は、使い方の「臨時ダイヤを入力する」に記載しています。',
            '列車・運用の追加と、置き換える列車の指定には編集の権限が必要です。臨時ダイヤの作成・編集・削除は、manager 権限を持つ利用者のみが行えます。',
        ],
    },
    '/admin/moderation': {
        lines: [
            '投稿を無効にするときは、投稿者の名前から、その投稿者のページを開いてください。',
            'このページは、投稿の管理を行う権限を持つ利用者のみが使用できます。',
        ],
    },
    '/admin/formation-modifications': {
        lines: [
            '「期間」で編集する期間を指定してから、改造の記録を追加・修正・削除します。変更は「保存」を選択するまで反映されません。',
            'このページは、manager 権限を持つ利用者のみが使用できます。',
        ],
    },
    '/register': {
        lines: [
            '目撃情報の投稿には登録が必要です。閲覧のみの場合、登録は不要です。',
            '登録後は、右上のアカウントのボタンからログインできます。',
        ],
    },
    '/guide': {
        lines: [
            '相鉄の運用の流れと、このサイトの使い方を説明しています。分からない言葉は、用語集で確認できます。',
        ],
    },
    '/glossary': {
        lines: [
            'このサイトで使用している言葉をまとめています。運用の流れを通して知りたい場合は、使い方をご覧ください。',
        ],
    },
};

const REVISION_COMPARISON_PATH =
    /^\/admin\/regular-timetable\/[^/]+\/comparison$/;

/** URL からパスの型を作る。`;` `?` `#` 以降と末尾の `/` を取り除く（`/` だけは残す） */
export function toHelpPath(url: string): string {
    const path = url.split(/[;?#]/)[0];
    const trimmed = path.replace(/\/+$/, '');
    return trimmed === '' ? '/' : trimmed;
}

/** パスの型から説明を探す。表に無ければ投稿者ページか、null */
export function findPageHelp(path: string): PageHelp | null {
    const found = PAGE_HELP_TABLE[path];
    if (found) {
        return found;
    }
    if (path.startsWith('/admin/moderation/users/')) {
        return MODERATION_USER;
    }
    // 詳細のページより前に判定する（どちらも /admin/regular-timetable/ で始まる）
    if (REVISION_COMPARISON_PATH.test(path)) {
        return REVISION_COMPARISON;
    }
    if (path.startsWith('/admin/regular-timetable/')) {
        return REGULAR_TIMETABLE_DETAIL;
    }
    return null;
}

/** 説明は無いが、ルートとして実在するページ（GA にそのまま送ってよいもの） */
const KNOWN_PAGES_WITHOUT_HELP = new Set([
    '/login',
    '/maintenance',
    '/privacy-policy',
    '/disclaimer',
]);

/**
 * GA の help_open・help_link に送るパスの型。投稿者の id や、どこにも当たらない任意の URL はそのまま送らない
 */
export function toHelpPage(path: string): string {
    if (path in PAGE_HELP_TABLE || KNOWN_PAGES_WITHOUT_HELP.has(path)) {
        return path;
    }
    if (path.startsWith('/admin/moderation/users/')) {
        return '/admin/moderation/users/:userId';
    }
    if (REVISION_COMPARISON_PATH.test(path)) {
        return '/admin/regular-timetable/:calendarId/comparison';
    }
    if (path.startsWith('/admin/regular-timetable/')) {
        return '/admin/regular-timetable/:calendarId';
    }
    return '(not-found)';
}
