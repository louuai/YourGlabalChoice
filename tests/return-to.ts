/**
 * RETURN-TO SANITISER — SECURITY TEST
 *
 * `?back=` carries list filter state from a list screen into a detail screen
 * and back out again. It arrives from the address bar, so a crafted link could
 * put anything in it. Reflecting that into an anchor would be an open redirect
 * sitting on a real admin page under a real "back to students" label.
 *
 * The first block below is the part that matters: hostile input must never
 * become a destination. The second block checks the feature still works.
 *
 * Run:  npx tsx tests/return-to.ts
 */
import { decodeReturnTo, encodeReturnTo } from '@/features/students/return-to';

let pass = 0, fail = 0;
const check = (n: string, got: string, want: string) => {
  if (got === want) {
    pass += 1;
    console.log(`  PASS  ${n}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${n}\n        got  ${got}\n        want ${want}`);
  }
};

const BASE = '/admin/students';

console.log('\nreturn-to: hostile input must never become a destination');
check('absolute http URL is discarded',        decodeReturnTo(BASE, 'https://evil.example/x'), BASE);
check('protocol-relative URL is discarded',    decodeReturnTo(BASE, '//evil.example'), BASE);
check('javascript: scheme is discarded',       decodeReturnTo(BASE, 'javascript:alert(1)'), BASE);
check('path traversal is discarded',           decodeReturnTo(BASE, '../../etc/passwd'), BASE);
check('unknown keys are dropped',              decodeReturnTo(BASE, 'redirect=https://evil.example'), BASE);
check('embedded URL under known key survives only as a value',
      decodeReturnTo(BASE, 'q=https://evil.example'), `${BASE}?q=https%3A%2F%2Fevil.example`);
check('empty input returns base',              decodeReturnTo(BASE, undefined), BASE);
check('array input takes first',               decodeReturnTo(BASE, ['stage=lead', 'stage=admitted']), `${BASE}?stage=lead`);

console.log('\nreturn-to: legitimate filters survive the round trip');
const encoded = encodeReturnTo({ q: 'maya', stage: 'under_review', agency: 'a1', page: '3', junk: 'x' });
check('encode keeps only known keys (emitted in ALLOWED_KEYS order)', encoded, 'q=maya&agency=a1&stage=under_review&page=3');
check('round trip restores the list', decodeReturnTo(BASE, encoded), `${BASE}?q=maya&agency=a1&stage=under_review&page=3`);

const long = 'x'.repeat(500);
const capped = decodeReturnTo(BASE, `q=${long}`);
check('overlong value is capped at 100', String(capped.length), String(`${BASE}?q=`.length + 100));

console.log(`\n  passed=${pass} failed=${fail}\n`);
process.exit(fail === 0 ? 0 : 1);
