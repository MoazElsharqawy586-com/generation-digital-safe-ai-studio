import { EGYPTIAN_GOVERNORATES } from './egyptianNationalId';

export interface LmsTraineeProfile {
  id: number;
  user_id?: number | null;
  trainee_number?: string;
  member_number?: string | null;
  member_id?: number | null;
  full_name?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  governorate?: string;
  qualification?: string;
  organization?: string;
  job_title?: string;
  specialization?: string;
  avatar_url?: string;
  is_instructor?: number | boolean;
  status?: string;
}

export const EGYPT_GOVERNORATES: string[] = Object.values(EGYPTIAN_GOVERNORATES);

export interface LmsCourse {
  id: number;
  slug?: string;
  title_ar: string;
  title_en?: string;
  track?: string;
  trainer_name?: string;
  description_ar?: string;
  description_en?: string;
  summary_ar?: string;
  summary_en?: string;
  cover_image?: string;
  start_date?: string;
  end_date?: string;
  registration_deadline?: string;
  hours?: number;
  delivery_mode?: 'online' | 'onsite' | 'hybrid' | string;
  location?: string;
  location_url?: string;
  meeting_url?: string;
  seats_total?: number;
  seats_taken?: number;
  enrolled_count?: number;
  enrollments_count?: number;
  lessons_count?: number;
  exams_count?: number;
  registration_status?: 'open' | 'closed' | 'completed' | string;
  is_published?: number;
  allow_public_registration?: number;
  min_attendance_percent?: number;
  pass_score_percent?: number;
  instructor_id?: number | null;
}

export function deliveryModeLabel(mode?: string, lang: 'ar' | 'en' = 'ar'): string {
  switch (mode) {
    case 'online':
      return lang === 'ar' ? 'أونلاين عن بُعد' : 'Online';
    case 'onsite':
      return lang === 'ar' ? 'حضوري مباشر' : 'Onsite';
    case 'hybrid':
      return lang === 'ar' ? 'هجين (حضوري + أونلاين)' : 'Hybrid';
    default:
      return lang === 'ar' ? 'تدريب معتمد' : 'Training';
  }
}
