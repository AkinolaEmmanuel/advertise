const MIN_DIGITS = 10;

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * WhatsApp links (wa.me) need the full international number with no "+" or leading 0.
 * Nigerian sellers usually type local numbers, so convert the common local formats:
 *   08012345678 -> 2348012345678     8012345678 -> 2348012345678
 *   +234 801 234 5678 / 2340801... -> 2348012345678
 * Numbers that already carry another country code are left alone.
 */
export function normalizeWhatsApp(value: string | null | undefined): string {
  let digits = digitsOnly(value ?? "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("2340")) digits = `234${digits.slice(4)}`;
  if (digits.length === 11 && digits.startsWith("0")) return `234${digits.slice(1)}`;
  if (digits.length === 10 && /^[789]/.test(digits)) return `234${digits}`;
  return digits;
}

export function hasWhatsAppContact(whatsapp: string | null | undefined): boolean {
  return normalizeWhatsApp(whatsapp).length >= MIN_DIGITS;
}

export function hasBankAccountContact(accountNumber: string | null | undefined): boolean {
  return digitsOnly(accountNumber ?? "").length >= MIN_DIGITS;
}

export function hasCheckoutContact(brand: {
  whatsapp?: string | null;
  account_number?: string | null;
}): boolean {
  return (
    hasWhatsAppContact(brand.whatsapp) ||
    hasBankAccountContact(brand.account_number)
  );
}

export function validateCheckoutContactInput(
  whatsapp: string,
  accountNumber: string
): { ok: true } | { ok: false; message: string } {
  if (hasWhatsAppContact(whatsapp) || hasBankAccountContact(accountNumber)) {
    return { ok: true };
  }
  return {
    ok: false,
    message:
      "Add a WhatsApp number or bank account number (at least 10 digits) so customers can checkout.",
  };
}
