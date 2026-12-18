import { describe, test, expect } from 'vitest'
import { isSafeRedirect } from './is-safe-redirect.js'

describe('isSafeRedirect', () => {
  test('returns true for a relative path', () => {
    expect(isSafeRedirect('/')).toBe(true)
  })

  test('returns true for a deeper relative path', () => {
    expect(isSafeRedirect('/search?q=test')).toBe(true)
  })

  test('returns false for an absolute URL', () => {
    expect(isSafeRedirect('https://evil.example.com')).toBe(false)
  })

  test('returns false for a protocol-relative URL', () => {
    expect(isSafeRedirect('//evil.example.com')).toBe(false)
  })

  test('returns false for null', () => {
    expect(isSafeRedirect(null)).toBe(false)
  })

  test('returns false for undefined', () => {
    expect(isSafeRedirect(undefined)).toBe(false)
  })

  test('returns false for empty string', () => {
    expect(isSafeRedirect('')).toBe(false)
  })

  test('returns false for non-string', () => {
    expect(isSafeRedirect(123)).toBe(false)
  })

  test('returns false for a backslash, which browsers read as a slash', () => {
    expect(isSafeRedirect('/\\evil.example.com')).toBe(false)
    expect(isSafeRedirect('/\\/evil.example.com')).toBe(false)
    expect(isSafeRedirect('/about\\..\\x')).toBe(false)
  })

  test('returns false for a control character, which browsers drop from an address', () => {
    for (const character of ['\t', '\n', '\r', '\u0000', '\u007f']) {
      expect(isSafeRedirect(`/${character}/evil.example.com`)).toBe(false)
    }
  })

  test('returns true for an encoded backslash or tab, which stays in the path', () => {
    expect(isSafeRedirect('/%5Cevil.example.com')).toBe(true)
    expect(isSafeRedirect('/%09/evil.example.com')).toBe(true)
  })

  test("returns true for the service's own addresses, query and language included", () => {
    expect(
      isSafeRedirect('/report-packaging-data/start?period=2026-H1&lang=cy')
    ).toBe(true)
    expect(isSafeRedirect('/cookies?updated=true&lang=en')).toBe(true)
  })
})
