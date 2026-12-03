const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** Tells an email from a phone number; a 9-digit local number is Tajik. */
export function parseLogin(raw: string): { email?: string; phone?: string } {
  const value = raw.trim().normalize('NFC');
  if (value.includes('@')) return EMAIL.test(value) ? { email: value.toLowerCase() } : {};
  if (!/^\+?[\d\s()-]+$/.test(value)) return {};
  const digits = value.replace(/\D/g, '');
  if (digits.length === 9 && !value.startsWith('+')) return { phone: `+992${digits}` };
  return digits.length >= 10 && digits.length <= 15 ? { phone: `+${digits}` } : {};
}
