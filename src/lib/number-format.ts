/**
 * 画面に出す数値の書式。桁区切りカンマは常に使わない（例: 1020）。
 * 既定の小数桁は toLocaleString の最大3桁（重量 62.5 など）を保つ。
 */
export const formatNumber = (value: number): string =>
  value.toLocaleString('en-US', { useGrouping: false })

/**
 * ボリューム（kg・回）の書式。kg 単位に揃え、整数でも小数第1位まで出す（例: 4180.0）。
 * 単位の有無は呼び出し側の既存レイアウトに従う。
 */
export const formatVolume = (value: number): string => value.toFixed(1)
