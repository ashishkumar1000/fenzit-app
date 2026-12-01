/**
 * The configured support number arrives as `+919279230451`; every surface that
 * prints it reads it as a phone number instead of showing the raw digits.
 */
export function formatSupportPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return phone;
}
