// A field label comes from the page, so it is untrusted text: no markup, no
// control characters, bounded length.
export const MAX_LABEL_LENGTH = 80;

// Pages echo user data back ("Enter the code sent to ana@example.com"), often
// masked and often on a fresh load, where there is no typed value to compare
// with. So addresses and long numbers never stay in a label.
const EMAIL = /[^\s@]*@[^\s@]+\.[^\s@.,;:!?()"']+/g;
const MASKED_NUMBER = /[*•]{2,}[\s\p{Pd}]*\p{Nd}+/gu;
const NUMBER = /[+(]*\p{Nd}(?:[\s\p{Pd}\p{Ps}\p{Pe}+./*•·_]*\p{Nd})+/gu;
const LONG_NUMBER_DIGITS = 5;
const REDACTED = '…';

function redact(text: string): string {
  return text
    .replace(EMAIL, REDACTED)
    .replace(NUMBER, (run) =>
      (run.match(/\p{Nd}/gu)?.length ?? 0) >= LONG_NUMBER_DIGITS ? REDACTED : run,
    )
    .replace(MASKED_NUMBER, REDACTED);
}

export function sanitizeLabel(text: string): string {
  const plain = text
    .slice(0, 2000)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\p{C}<>]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(redact(plain)).slice(0, MAX_LABEL_LENGTH).join('').trim();
}
