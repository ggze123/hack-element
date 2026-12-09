/**
 * Hard Pass/Fail Disqualification Gate guard (Hackathon rules):
 * Never allow company names, corporate suffixes, legal cases, or court references.
 * Negative lookahead on ศาล avoids harmless Thai admin names like ท่าศาลา and ไพศาลี,
 * while SAFE_NON_COURT_WORDS_REGEX strips everyday non-court words (มหาศาล, ศาลพระภูมิ, etc.).
 * No /g flag is used on FORBIDDEN_ENTITY_REGEX so repeated .test() calls remain stateless.
 */
const SAFE_NON_COURT_WORDS_REGEX = /มหาศาล|ศาลพระภูมิ|ศาลเจ้า|ศาลหลักเมือง/g;

function normalizeForCompliance(text: string): string {
  return text
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(SAFE_NON_COURT_WORDS_REGEX, " ");
}

export const FORBIDDEN_ENTITY_REGEX =
  /บริษัท|บ\.?จ\.?ก\.?|บ\.?ม\.?จ\.?|ห\.?จ\.?ก\.?|ห้างหุ้นส่วนจำกัด|คดี|ศาล(?![าี])|\bCo\.?,?\s*Ltd\b\.?|\bP\.?C\.?L\b\.?|\b(?:Corp|Inc|Limited)\b\.?/i;

export function hasForbiddenEntity(text: string): boolean {
  return FORBIDDEN_ENTITY_REGEX.test(normalizeForCompliance(text));
}

export function assertNoForbiddenEntities(text: string): string {
  if (FORBIDDEN_ENTITY_REGEX.test(normalizeForCompliance(text))) {
    throw new Error("Compliance gate failure: forbidden entity token detected.");
  }
  return text;
}
