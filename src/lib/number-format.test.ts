import { describe, expect, it } from 'vitest'
import { formatNumber, formatVolume } from './number-format'

describe('formatNumber', () => {
  it('桁区切りカンマを付けない', () => {
    expect(formatNumber(1020)).toBe('1020')
    expect(formatNumber(-1234.5)).toBe('-1234.5')
  })

  it('浮動小数の誤差を既定の小数桁で丸める', () => {
    expect(formatNumber(62.300000000000004)).toBe('62.3')
  })
})

describe('formatVolume', () => {
  it('整数でも小数第1位まで出す', () => {
    expect(formatVolume(0)).toBe('0.0')
    expect(formatVolume(4180)).toBe('4180.0')
    expect(formatVolume(13500)).toBe('13500.0')
  })

  it('小数第2位以降を四捨五入する', () => {
    expect(formatVolume(13.5)).toBe('13.5')
    expect(formatVolume(1234.56)).toBe('1234.6')
    expect(formatVolume(12.34)).toBe('12.3')
  })
})
