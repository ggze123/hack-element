/**
 * Hard Pass/Fail Disqualification Gate guard (Hackathon rules):
 * Never allow company names, corporate suffixes, legal cases, or court references.
 * Negative lookahead on ศาล avoids harmless Thai admin names like ท่าศาลา and ไพศาลี.
 * No /g flag is used so repeated .test() calls remain stateless.
 */
export const FORBIDDEN_ENTITY_REGEX = /บริษัท|บจก\.?|บมจ\.?|หจก\.?|คดี|ศาล(?![าี])|Co\.,?\s*Ltd|PCL/i;

export function hasForbiddenEntity(text: string): boolean {
  return FORBIDDEN_ENTITY_REGEX.test(text);
}

export function assertNoForbiddenEntities(text: string): string {
  if (FORBIDDEN_ENTITY_REGEX.test(text)) {
    throw new Error("Compliance gate failure: forbidden entity token detected.");
  }
  return text;
}
