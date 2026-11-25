/**
 * A "?next=" destination we may send the student to after sign-up or onboarding: an in-app path only
 * ("/neet/syllabus", "/exams?category=banking"). Anything else (other sites, "//host", backslashes) is dropped.
 */
export function safeNext(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('://')) return undefined;
  return value;
}
