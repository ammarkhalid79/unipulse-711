const ENV_DOMAINS_RAW = (import.meta.env.VITE_UNIVERSITY_EMAIL_DOMAIN as string | undefined) ?? '';
const ENV_BOOTSTRAP_ADMINS_RAW = (import.meta.env.VITE_BOOTSTRAP_ADMIN_EMAIL as string | undefined) ?? '';

// Default runtime bootstrap admin email provisioned for initial access
const RUNTIME_BOOTSTRAP_ADMIN = 'muhammadammarkhalid79@gmail.com';

const DOMAIN_PATTERN = /^[a-z0-9.-]+\.[a-z]{2,}$/;

export function parseDomainList(raw: string): string[] {
  return raw
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter((d) => DOMAIN_PATTERN.test(d));
}

export function getEnvAllowedDomains(): string[] {
  return parseDomainList(ENV_DOMAINS_RAW);
}

export function getBootstrapAdminEmails(): string[] {
  const fromEnv = parseDomainList(ENV_BOOTSTRAP_ADMINS_RAW);
  return Array.from(new Set([RUNTIME_BOOTSTRAP_ADMIN, ...fromEnv]));
}

export function isBootstrapAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getBootstrapAdminEmails().includes(email.trim().toLowerCase());
}

export interface DomainValidationResult {
  allowed: boolean;
  reason?: string;
  activeDomains: string[];
}

/**
 * Checks if an email matches the configured university email domain(s).
 * Precedence:
 * 1. Bootstrap admin email is always permitted so initial setup cannot lock out admins.
 * 2. If `VITE_UNIVERSITY_EMAIL_DOMAIN` env var is non-empty, it enforces those domains.
 * 3. Otherwise, falls back to Firestore `settings/auth.allowedDomains` if provided.
 * 4. If neither specifies domains, any valid email is permitted (dev/open mode).
 */
export function validateUniversityEmail(
  email: string,
  firestoreDomains: string[] = []
): DomainValidationResult {
  const normalized = email.trim().toLowerCase();
  const emailParts = normalized.split('@');
  if (emailParts.length !== 2 || !emailParts[1]) {
    return {
      allowed: false,
      reason: 'Enter a valid university email address.',
      activeDomains: getActiveAllowedDomains(firestoreDomains),
    };
  }

  const domain = emailParts[1];
  const activeDomains = getActiveAllowedDomains(firestoreDomains);

  if (isBootstrapAdminEmail(normalized)) {
    return { allowed: true, activeDomains };
  }

  if (activeDomains.length === 0) {
    return { allowed: true, activeDomains: [] };
  }

  const matches = activeDomains.some((allowedDomain) => domain === allowedDomain);
  if (!matches) {
    return {
      allowed: false,
      reason: `Only university email addresses (${activeDomains.map((d) => `@${d}`).join(', ')}) are permitted.`,
      activeDomains,
    };
  }

  return { allowed: true, activeDomains };
}

// Default fallback domain when VITE_UNIVERSITY_EMAIL_DOMAIN and Firestore settings are unset
const DEFAULT_UNIVERSITY_DOMAIN = 'gmail.com';

export function getActiveAllowedDomains(firestoreDomains: string[] = []): string[] {
  const envDomains = getEnvAllowedDomains();
  if (envDomains.length > 0) return envDomains;
  const dbDomains = firestoreDomains
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  if (dbDomains.length > 0) return dbDomains;
  return [DEFAULT_UNIVERSITY_DOMAIN];
}
