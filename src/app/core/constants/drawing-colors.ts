/**
 * 描画の色（docs/design.md「色の掟 7」）。運用行路図は SVG を文字列にして画像に書き出すので、
 * CSS の変数（var(--color-*)）が書き出し先で効かない。そのため値を 16 進でここに集める。
 * 値は src/tokens.css のトークンと同じにし、対応するトークンの名前を添える。
 * 種別色の無い列車の塗りは、画面と書き出しの両方に流れるので、画面だけの部品もここから取る。
 */
export const DRAWING_COLORS = {
    /** --color-ink（oklch(21% 0.05 263)） */
    ink: '#0c172f',
    /** --color-muted（oklch(52% 0.028 263)）。区間の外の駅名など */
    muted: '#60697a',
    /** --color-paper（oklch(99% 0.004 263)） */
    paper: '#fafcff',
    /** --color-structure */
    structure: '#001556',
    /** --color-band-weekday */
    bandWeekday: '#1d4ed8',
    /** --color-band-holiday */
    bandHoliday: '#b7191c',
    /** --color-trip-class-fallback。種別色の無い列車と回送の塗り。DB の回送・試運転・不明と同じ値 */
    tripClassFallback: '#8a8a8a',
    /** --color-accent-deep（oklch(52% 0.2 48.5)）。臨時の列車の ◆ */
    accentDeep: '#bc2f00',
    /** カードの面（tw-bg-white・docs/design.md 面の掟）。線や印の下を抜く塗り */
    surface: '#ffffff',
} as const;
