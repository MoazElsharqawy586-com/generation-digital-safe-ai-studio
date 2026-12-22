import {
  EGYPTIAN_GOVERNORATES,
  NATIONAL_ID_FORMAT_OK_AR,
  NATIONAL_ID_GOV_DISCLAIMER_AR,
  detectNationalIdConflicts,
  maskEgyptianNationalId,
  normalizeArabicDigits,
  parseEgyptianNationalId,
  type NationalIdConflict,
  type ParsedEgyptianNationalId
} from '../src/lib/egyptianNationalId.ts';

export {
  EGYPTIAN_GOVERNORATES,
  NATIONAL_ID_FORMAT_OK_AR,
  NATIONAL_ID_GOV_DISCLAIMER_AR,
  detectNationalIdConflicts,
  maskEgyptianNationalId,
  normalizeArabicDigits,
  parseEgyptianNationalId
};
export type { NationalIdConflict, ParsedEgyptianNationalId };

export interface GovernmentVerificationResult {
  verified: boolean;
  mode: 'format_only' | 'government_api';
  statusCode: 'format_verified_unverified_gov' | 'gov_verified' | 'gov_rejected' | 'gov_unavailable';
  messageAr: string;
  referenceId?: string;
}

/**
 * Clean integration contract for a future authorized government identity verification API.
 * Never claims government verification when no official provider is configured.
 */
export interface GovernmentIdentityVerifier {
  verify(input: { nationalId: string; fullName?: string; birthDateISO?: string }): Promise<GovernmentVerificationResult>;
}

class FormatOnlyIdentityVerifier implements GovernmentIdentityVerifier {
  async verify(): Promise<GovernmentVerificationResult> {
    return {
      verified: false,
      mode: 'format_only',
      statusCode: 'format_verified_unverified_gov',
      messageAr: NATIONAL_ID_GOV_DISCLAIMER_AR
    };
  }
}

export const defaultGovernmentIdentityVerifier: GovernmentIdentityVerifier = new FormatOnlyIdentityVerifier();

export function normalizeAsciiPhone(raw: unknown): string {
  return normalizeArabicDigits(String(raw || ''))
    .replace(/[\s\-()]/g, '')
    .replace(/^\+20/, '0')
    .replace(/^20(?=1\d{9}$)/, '0');
}

export function redactNationalIdsFromText(text: string): string {
  return String(text || '').replace(/\b[23]\d{13}\b/g, (match) => maskEgyptianNationalId(match));
}

export function redactNationalIdFromObject(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (k === 'national_id_number' || k === 'nationalIdNumber' || k === 'national_id') {
      out[k] = typeof v === 'string' ? maskEgyptianNationalId(v) : '***';
    } else if (typeof v === 'string') {
      out[k] = redactNationalIdsFromText(v);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = redactNationalIdFromObject(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}
