// Open-redirect prevention utility.
//
// When the cookie banner form submits, it includes a returnUrl so the
// server can redirect the user back to the page they were on. An attacker
// could try to inject an external URL (e.g. https://evil.com or //evil.com)
// to redirect users off-site after accepting cookies.
//
// This function ensures the URL:
// - Is a string
// - Starts with "/" (relative to the current origin)
// - Does NOT start with "//" (protocol-relative URL, which would navigate
//   to an external domain)

// - Has no backslash and no control character (tab, newline and the like):
//   browsers read a backslash as a slash, and drop tabs and newlines from an
//   address, so "/\evil.com" and "/<tab>/evil.com" would both go to
//   //evil.com. An encoded one (%5C, %09) stays in the path, so it's safe.

// The control characters: the C0 range, U+0000 to U+001F (tab, newline, carriage return and the like), and
// U+007F, delete.
const FIRST_PRINTABLE_CHARACTER = 0x20
const DELETE_CHARACTER = 0x7f

const isControlCharacter = (character) => {
  const code = character.codePointAt(0)
  return code < FIRST_PRINTABLE_CHARACTER || code === DELETE_CHARACTER
}

export function isSafeRedirect(url) {
  if (!url || typeof url !== 'string') {
    return false
  }
  return (
    url.startsWith('/') &&
    !url.startsWith('//') &&
    !url.includes('\\') &&
    ![...url].some(isControlCharacter)
  )
}
