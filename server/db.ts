import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(BACKUPS_DIR)) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}
export const PRIVATE_TRAINERS_DIR = path.resolve(UPLOADS_DIR, 'private_trainers');
for (const sub of ['images', 'logos', 'avatars', 'documents', 'media', 'certificates', 'private_trainers']) {
  const dir = path.join(UPLOADS_DIR, sub);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export const DB_PATH = path.join(DATA_DIR, 'sdg_initiative.db');
export const db = new Database(DB_PATH);

db.pragma('busy_timeout = 5000');
try {
  db.pragma('journal_mode = DELETE');
} catch (err) {
  console.warn('SQLite journal_mode notice:', err);
}
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      status TEXT NOT NULL DEFAULT 'active',
      avatar_url TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'admin',
      permissions_json TEXT NOT NULL DEFAULT '[]',
      title_ar TEXT DEFAULT 'مشرف',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS committees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      logo_url TEXT DEFAULT '',
      description_ar TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      tasks_ar TEXT NOT NULL DEFAULT '[]',
      tasks_en TEXT NOT NULL DEFAULT '[]',
      head_name TEXT DEFAULT '',
      head_title TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      member_number TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      full_name_en TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      birth_date TEXT DEFAULT '',
      gender TEXT DEFAULT '',
      governorate TEXT DEFAULT '',
      area TEXT DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      qualification TEXT DEFAULT '',
      university_school TEXT DEFAULT '',
      major TEXT DEFAULT '',
      graduation_year TEXT DEFAULT '',
      committee_id INTEGER,
      position_title TEXT DEFAULT 'عضو عامل',
      status TEXT NOT NULL DEFAULT 'active',
      joined_at TEXT NOT NULL DEFAULT (date('now')),
      renewed_at TEXT DEFAULT '',
      expires_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (committee_id) REFERENCES committees(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS membership_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_number TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      avatar_url TEXT DEFAULT '',
      birth_date TEXT DEFAULT '',
      gender TEXT DEFAULT '',
      governorate TEXT DEFAULT '',
      area TEXT DEFAULT '',
      phone TEXT NOT NULL,
      whatsapp TEXT DEFAULT '',
      email TEXT NOT NULL,
      qualification TEXT DEFAULT '',
      university_school TEXT DEFAULT '',
      major TEXT DEFAULT '',
      graduation_year TEXT DEFAULT '',
      experiences TEXT DEFAULT '',
      skills TEXT DEFAULT '',
      interests TEXT DEFAULT '',
      preferred_committee_id INTEGER,
      assigned_committee_id INTEGER,
      reason TEXT DEFAULT '',
      availability TEXT DEFAULT '',
      cv_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      admin_notes TEXT DEFAULT '',
      reviewed_by TEXT DEFAULT '',
      reviewed_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (preferred_committee_id) REFERENCES committees(id) ON DELETE SET NULL,
      FOREIGN KEY (assigned_committee_id) REFERENCES committees(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS committee_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      committee_id INTEGER NOT NULL,
      member_id INTEGER,
      person_name TEXT NOT NULL,
      role_title TEXT NOT NULL DEFAULT 'عضو لجنة',
      avatar_url TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      joined_at TEXT DEFAULT (date('now')),
      is_head INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (committee_id) REFERENCES committees(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS leadership (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name_ar TEXT NOT NULL,
      name_en TEXT DEFAULT '',
      role_ar TEXT NOT NULL,
      role_en TEXT DEFAULT '',
      tier TEXT NOT NULL DEFAULT 'board',
      committee_id INTEGER,
      avatar_url TEXT DEFAULT '',
      bio_ar TEXT DEFAULT '',
      bio_en TEXT DEFAULT '',
      joined_at TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (committee_id) REFERENCES committees(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS news (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      excerpt_ar TEXT DEFAULT '',
      excerpt_en TEXT DEFAULT '',
      content_ar TEXT NOT NULL,
      content_en TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      gallery_json TEXT NOT NULL DEFAULT '[]',
      author_name TEXT DEFAULT 'المكتب الإعلامي',
      category TEXT DEFAULT 'أخبار المبادرة',
      keywords TEXT DEFAULT '',
      committee_id INTEGER,
      status TEXT NOT NULL DEFAULT 'published',
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (committee_id) REFERENCES committees(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      event_type TEXT NOT NULL DEFAULT 'workshop',
      description_ar TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      gallery_json TEXT NOT NULL DEFAULT '[]',
      event_date TEXT NOT NULL,
      location TEXT DEFAULT '',
      organizer TEXT DEFAULT 'مبادرة جيل رقمي آمن',
      partners_text TEXT DEFAULT '',
      registration_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'upcoming',
      committee_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (committee_id) REFERENCES committees(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS event_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      governorate TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS trainings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      track TEXT NOT NULL DEFAULT 'cybersecurity',
      trainer_name TEXT DEFAULT '',
      description_ar TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      start_date TEXT DEFAULT '',
      hours INTEGER NOT NULL DEFAULT 12,
      delivery_mode TEXT NOT NULL DEFAULT 'hybrid',
      seats_total INTEGER NOT NULL DEFAULT 50,
      seats_taken INTEGER NOT NULL DEFAULT 0,
      external_registration_url TEXT DEFAULT '',
      registration_status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS training_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      training_id INTEGER NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      governorate TEXT DEFAULT '',
      member_number TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (training_id) REFERENCES trainings(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      description_ar TEXT NOT NULL,
      description_en TEXT DEFAULT '',
      objectives_ar TEXT DEFAULT '',
      objectives_en TEXT DEFAULT '',
      target_audience_ar TEXT DEFAULT '',
      target_audience_en TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      gallery_json TEXT NOT NULL DEFAULT '[]',
      execution_date TEXT DEFAULT '',
      partners_text TEXT DEFAULT '',
      results_ar TEXT DEFAULT '',
      results_en TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS partners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name_ar TEXT NOT NULL,
      name_en TEXT DEFAULT '',
      partner_type TEXT NOT NULL DEFAULT 'supporter',
      description_ar TEXT DEFAULT '',
      description_en TEXT DEFAULT '',
      logo_url TEXT NOT NULL,
      website_url TEXT DEFAULT '',
      show_in_marquee INTEGER NOT NULL DEFAULT 1,
      marquee_order INTEGER NOT NULL DEFAULT 0,
      is_visible INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS partner_logos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      partner_id INTEGER NOT NULL,
      label TEXT DEFAULT '',
      logo_url TEXT NOT NULL,
      variant TEXT NOT NULL DEFAULT 'color',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (partner_id) REFERENCES partners(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS albums (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      category TEXT NOT NULL DEFAULT 'events',
      description_ar TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gallery (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      album_id INTEGER,
      media_type TEXT NOT NULL DEFAULT 'image',
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      url TEXT NOT NULL,
      thumbnail_url TEXT DEFAULT '',
      event_date TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      certificate_number TEXT NOT NULL UNIQUE,
      member_id INTEGER,
      recipient_name TEXT NOT NULL,
      recipient_email TEXT DEFAULT '',
      course_title TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      trainer_name TEXT DEFAULT '',
      template_style TEXT NOT NULL DEFAULT 'official_navy',
      status TEXT NOT NULL DEFAULT 'valid',
      qr_token TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS digital_library (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      category TEXT NOT NULL DEFAULT 'pdf_guide',
      description_ar TEXT DEFAULT '',
      description_en TEXT DEFAULT '',
      file_url TEXT DEFAULT '',
      external_url TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      downloads_count INTEGER NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      target_email TEXT DEFAULT '',
      target_role TEXT DEFAULT '',
      title_ar TEXT NOT NULL,
      message_ar TEXT NOT NULL,
      ref_type TEXT DEFAULT '',
      ref_id TEXT DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_key TEXT NOT NULL UNIQUE,
      update_type TEXT NOT NULL DEFAULT 'announcement',
      badge_ar TEXT DEFAULT '',
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      summary_ar TEXT DEFAULT '',
      summary_en TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      target_url TEXT NOT NULL DEFAULT '/',
      is_published INTEGER NOT NULL DEFAULT 1,
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS whatsapp_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL UNIQUE,
      consent_given INTEGER NOT NULL DEFAULT 1,
      consent_source TEXT DEFAULT 'website_widget',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      unsubscribed_at TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS whatsapp_dispatch_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      update_id INTEGER,
      target_count INTEGER NOT NULL DEFAULT 0,
      sent_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'unconfigured',
      error_message TEXT DEFAULT '',
      actor_email TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (update_id) REFERENCES site_updates(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS card_designs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      card_type TEXT NOT NULL DEFAULT 'standard',
      front_bg TEXT NOT NULL DEFAULT '#0A192F',
      back_bg TEXT NOT NULL DEFAULT '#0F172A',
      accent_color TEXT NOT NULL DEFAULT '#06B6D4',
      text_color TEXT NOT NULL DEFAULT '#FFFFFF',
      orientation TEXT NOT NULL DEFAULT 'landscape',
      show_expiry INTEGER NOT NULL DEFAULT 1,
      footer_note_ar TEXT NOT NULL DEFAULT 'تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي',
      is_default INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS card_logos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      logo_url TEXT NOT NULL,
      side TEXT NOT NULL DEFAULT 'front',
      card_type TEXT NOT NULL DEFAULT 'all',
      x_percent REAL NOT NULL DEFAULT 10,
      y_percent REAL NOT NULL DEFAULT 10,
      width_px INTEGER NOT NULL DEFAULT 44,
      height_px INTEGER NOT NULL DEFAULT 44,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS membership_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      card_number TEXT NOT NULL UNIQUE,
      design_id INTEGER,
      issue_date TEXT NOT NULL,
      expiry_date TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      qr_token TEXT NOT NULL,
      issued_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
      FOREIGN KEY (design_id) REFERENCES card_designs(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_user_id INTEGER,
      admin_email TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT DEFAULT '',
      details_json TEXT DEFAULT '{}',
      ip_address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS join_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_ar TEXT NOT NULL,
      question_en TEXT DEFAULT '',
      field_type TEXT NOT NULL DEFAULT 'text',
      options_json TEXT NOT NULL DEFAULT '[]',
      placeholder_ar TEXT DEFAULT '',
      is_required INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS brand_logos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_ar TEXT NOT NULL,
      title_en TEXT DEFAULT '',
      role_key TEXT NOT NULL DEFAULT 'partner',
      logo_url TEXT NOT NULL,
      alt_text TEXT DEFAULT '',
      placement TEXT NOT NULL DEFAULT 'general',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_assignments_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      scope_type TEXT NOT NULL DEFAULT 'committee',
      committee_id INTEGER,
      position_title TEXT NOT NULL,
      role_key TEXT NOT NULL DEFAULT 'committee_member',
      action_type TEXT NOT NULL DEFAULT 'assign',
      assigned_by TEXT DEFAULT '',
      started_at TEXT NOT NULL DEFAULT (date('now')),
      ended_at TEXT DEFAULT '',
      is_current INTEGER NOT NULL DEFAULT 1,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
      FOREIGN KEY (committee_id) REFERENCES committees(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS member_profile_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      field_name TEXT NOT NULL,
      old_value TEXT DEFAULT '',
      new_value TEXT DEFAULT '',
      actor_email TEXT DEFAULT '',
      actor_role TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS card_issuance_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id INTEGER,
      member_id INTEGER NOT NULL,
      card_number TEXT NOT NULL,
      event_type TEXT NOT NULL DEFAULT 'issued',
      details TEXT DEFAULT '',
      actor_email TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (card_id) REFERENCES membership_cards(id) ON DELETE SET NULL,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS committee_announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      committee_id INTEGER NOT NULL,
      title_ar TEXT NOT NULL,
      body_ar TEXT NOT NULL,
      author_name TEXT DEFAULT 'إدارة اللجنة',
      author_email TEXT DEFAULT '',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (committee_id) REFERENCES committees(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS persistent_media_blobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      public_url TEXT NOT NULL UNIQUE,
      folder TEXT NOT NULL DEFAULT 'uploads',
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      data_blob BLOB NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS trainer_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_number TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      birth_date TEXT NOT NULL DEFAULT '',
      national_id_number TEXT NOT NULL DEFAULT '',
      governorate TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      qualification TEXT NOT NULL DEFAULT '',
      academic_specialization TEXT NOT NULL DEFAULT '',
      university_institution TEXT NOT NULL DEFAULT '',
      academic_degree TEXT NOT NULL DEFAULT '',
      current_job TEXT NOT NULL DEFAULT '',
      main_specialization TEXT NOT NULL DEFAULT '',
      additional_specializations_json TEXT NOT NULL DEFAULT '[]',
      years_of_experience TEXT NOT NULL DEFAULT '',
      worked_as_trainer_before TEXT NOT NULL DEFAULT 'لا',
      previous_training_entities TEXT NOT NULL DEFAULT '',
      target_age_groups TEXT NOT NULL DEFAULT '',
      trainees_count TEXT NOT NULL DEFAULT '',
      training_experience_desc TEXT NOT NULL DEFAULT '',
      has_tot_certificate TEXT NOT NULL DEFAULT 'لا',
      has_professional_certs TEXT NOT NULL DEFAULT 'لا',
      cv_file_url TEXT NOT NULL DEFAULT '',
      qualification_file_url TEXT NOT NULL DEFAULT '',
      certificates_urls_json TEXT NOT NULL DEFAULT '[]',
      tot_certificate_url TEXT NOT NULL DEFAULT '',
      portfolio_url TEXT NOT NULL DEFAULT '',
      proposed_program_title TEXT NOT NULL DEFAULT '',
      proposed_program_desc TEXT NOT NULL DEFAULT '',
      training_objectives TEXT NOT NULL DEFAULT '',
      proposed_hours TEXT NOT NULL DEFAULT '',
      program_target_audience TEXT NOT NULL DEFAULT '',
      delivery_mode TEXT NOT NULL DEFAULT 'هجين',
      declaration_accuracy INTEGER NOT NULL DEFAULT 0,
      declaration_review INTEGER NOT NULL DEFAULT 0,
      declaration_standards INTEGER NOT NULL DEFAULT 0,
      directory_consent INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'new',
      admin_notes TEXT NOT NULL DEFAULT '',
      interview_notes TEXT NOT NULL DEFAULT '',
      evaluation_score TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT NOT NULL DEFAULT '',
      trainer_profile_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS trainer_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_id INTEGER UNIQUE,
      trainer_number TEXT NOT NULL UNIQUE,
      card_number TEXT NOT NULL UNIQUE,
      qr_token TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '',
      governorate TEXT NOT NULL DEFAULT '',
      qualification TEXT NOT NULL DEFAULT '',
      academic_degree TEXT NOT NULL DEFAULT '',
      current_job TEXT NOT NULL DEFAULT '',
      main_specialization TEXT NOT NULL DEFAULT '',
      additional_specializations_json TEXT NOT NULL DEFAULT '[]',
      years_of_experience TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      proposed_program_title TEXT NOT NULL DEFAULT '',
      accrediting_body TEXT NOT NULL DEFAULT 'لجنة الاعتماد والتدريب — مبادرة جيل رقمي آمن',
      status TEXT NOT NULL DEFAULT 'approved',
      directory_consent INTEGER NOT NULL DEFAULT 0,
      is_listed_in_directory INTEGER NOT NULL DEFAULT 0,
      approved_by TEXT NOT NULL DEFAULT '',
      approved_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (application_id) REFERENCES trainer_applications(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS trainer_status_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trainer_application_id INTEGER NOT NULL,
      old_status TEXT NOT NULL DEFAULT '',
      new_status TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      interview_notes TEXT NOT NULL DEFAULT '',
      evaluation_score TEXT NOT NULL DEFAULT '',
      actor_email TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (trainer_application_id) REFERENCES trainer_applications(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_preview TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'general',
      related_ref TEXT NOT NULL DEFAULT '',
      delivery_status TEXT NOT NULL DEFAULT 'logged_unconfigured',
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      consent_given INTEGER NOT NULL DEFAULT 1,
      consent_source TEXT NOT NULL DEFAULT 'homepage_newsletter',
      unsubscribe_token TEXT NOT NULL UNIQUE,
      subscribed_at TEXT NOT NULL DEFAULT (datetime('now')),
      unsubscribed_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS newsletter_campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      content_key TEXT NOT NULL UNIQUE,
      content_type TEXT NOT NULL DEFAULT 'news',
      title_ar TEXT NOT NULL,
      summary_ar TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      target_path TEXT NOT NULL DEFAULT '/',
      target_url TEXT NOT NULL DEFAULT '',
      total_subscribers INTEGER NOT NULL DEFAULT 0,
      sent_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      skipped_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      transport_provider TEXT NOT NULL DEFAULT '',
      error_summary TEXT NOT NULL DEFAULT '',
      triggered_by TEXT NOT NULL DEFAULT 'auto_publish',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS newsletter_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER NOT NULL,
      subscriber_id INTEGER,
      subscriber_email TEXT NOT NULL,
      content_key TEXT NOT NULL,
      subject TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      provider TEXT NOT NULL DEFAULT '',
      provider_message_id TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      attempts INTEGER NOT NULL DEFAULT 1,
      sent_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(content_key, subscriber_email),
      FOREIGN KEY (campaign_id) REFERENCES newsletter_campaigns(id) ON DELETE CASCADE,
      FOREIGN KEY (subscriber_id) REFERENCES newsletter_subscribers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS newsletter_lists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL DEFAULT '',
      description_ar TEXT NOT NULL DEFAULT '',
      brevo_list_id INTEGER,
      brevo_folder_id INTEGER,
      is_system INTEGER NOT NULL DEFAULT 0,
      is_public INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS newsletter_webhook_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      brevo_message_id TEXT NOT NULL DEFAULT '',
      brevo_campaign_id INTEGER,
      campaign_id INTEGER,
      subject TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT '',
      link_url TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL DEFAULT '{}',
      event_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_status ON newsletter_subscribers(status);
    CREATE INDEX IF NOT EXISTS idx_newsletter_deliveries_status ON newsletter_deliveries(status);
    CREATE INDEX IF NOT EXISTS idx_newsletter_deliveries_campaign ON newsletter_deliveries(campaign_id);
    CREATE INDEX IF NOT EXISTS idx_newsletter_webhook_email ON newsletter_webhook_events(email);
    CREATE INDEX IF NOT EXISTS idx_newsletter_webhook_campaign ON newsletter_webhook_events(campaign_id);
  `);

  ensureSchemaMigrations();
  seedInitialData();
  migrateLogosAndDefaults();
}

function ensureColumn(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function ensureSchemaMigrations() {
  // Always create a verified pre-migration backup snapshot once before applying v2 upgrades
  try {
    const preBackupDone = db.prepare("SELECT value FROM settings WHERE key = 'backup_pre_official_card_v2_2026_12_13'").get();
    if (!preBackupDone) {
      const snap = createVerifiedBackupSnapshot('pre_v2_official');
      if (snap.integrityOk) {
        db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('backup_pre_official_card_v2_2026_12_13', ?, datetime('now'))").run(snap.filename);
      }
    }
  } catch (err) {
    console.warn('Pre-migration backup notice:', err);
  }

  ensureColumn('members', 'national_id_number', "TEXT DEFAULT ''");
  ensureColumn('members', 'national_id_front_url', "TEXT DEFAULT ''");
  ensureColumn('members', 'national_id_back_url', "TEXT DEFAULT ''");

  ensureColumn('membership_applications', 'national_id_number', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'national_id_front_url', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'national_id_back_url', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'custom_answers_json', "TEXT DEFAULT '[]'");

  // Rich media, SEO & per-entity logo/OG fields
  ensureColumn('news', 'cover_alt', "TEXT DEFAULT ''");
  ensureColumn('news', 'department_ar', "TEXT DEFAULT ''");
  ensureColumn('news', 'share_image_url', "TEXT DEFAULT ''");
  ensureColumn('news', 'logo_url', "TEXT DEFAULT ''");

  ensureColumn('projects', 'cover_alt', "TEXT DEFAULT ''");
  ensureColumn('projects', 'share_image_url', "TEXT DEFAULT ''");
  ensureColumn('projects', 'logo_url', "TEXT DEFAULT ''");

  ensureColumn('events', 'cover_alt', "TEXT DEFAULT ''");
  ensureColumn('events', 'share_image_url', "TEXT DEFAULT ''");
  ensureColumn('events', 'logo_url', "TEXT DEFAULT ''");

  ensureColumn('gallery', 'caption_ar', "TEXT DEFAULT ''");
  ensureColumn('gallery', 'alt_text', "TEXT DEFAULT ''");
  ensureColumn('gallery', 'entity_type', "TEXT DEFAULT 'none'");
  ensureColumn('gallery', 'entity_id', 'INTEGER');

  ensureColumn('committees', 'deputy_head_name', "TEXT DEFAULT ''");
  ensureColumn('committees', 'coordinator_name', "TEXT DEFAULT ''");
  ensureColumn('leadership', 'governorate', "TEXT DEFAULT ''");

  // Customizable electronic card design text, leadership signatures & custom fields
  ensureColumn('card_designs', 'header_title_ar', "TEXT DEFAULT 'جيل رقمي آمن'");
  ensureColumn('card_designs', 'header_title_en', "TEXT DEFAULT 'SAFE DIGITAL GENERATION'");
  ensureColumn('card_designs', 'header_subtitle_ar', "TEXT DEFAULT 'معاً لمستقبل رقمي آمن'");
  ensureColumn('card_designs', 'card_badge_ar', "TEXT DEFAULT 'كارنيه عضوية'");
  ensureColumn('card_designs', 'side_slogan_ar', "TEXT DEFAULT 'جيل واع .. مجتمع أكثر أماناً'");
  ensureColumn('card_designs', 'verify_badge_ar', "TEXT DEFAULT 'تحقق من صحة الكارنيه'");
  ensureColumn('card_designs', 'vp_title_ar', "TEXT DEFAULT 'نائب رئيس المبادرة'");
  ensureColumn('card_designs', 'vp_names_ar', "TEXT DEFAULT 'أ. أحمد نصار\nأ. أماني عبد الفتاح\nد. داليا نصار'");
  ensureColumn('card_designs', 'president_title_ar', "TEXT DEFAULT 'رئيس المبادرة'");
  ensureColumn('card_designs', 'president_name_ar', "TEXT DEFAULT 'م. معاذ محمود الشرقاوي'");
  ensureColumn('card_designs', 'president_signature_url', "TEXT DEFAULT ''");
  ensureColumn('card_designs', 'president_signature_text', "TEXT DEFAULT ''");
  ensureColumn('card_designs', 'founder_label_ar', "TEXT DEFAULT 'مؤسس المبادرة'");
  ensureColumn('card_designs', 'founder_name_ar', "TEXT DEFAULT 'م / معاذ محمود الشرقاوي'");
  ensureColumn('card_designs', 'template_version', "TEXT DEFAULT 'official_v2'");
  ensureColumn('card_designs', 'stamp_url', "TEXT DEFAULT '/assets/aistudio/file_000000006a4c820a8bb98e0bc0a1a48d_248264a5.png'");
  ensureColumn('card_designs', 'show_stamp', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('card_designs', 'stamp_position', "TEXT DEFAULT 'over_signature'");
  ensureColumn('card_designs', 'whatsapp_number', "TEXT DEFAULT '01277714301'");
  ensureColumn('card_designs', 'back_title_ar', "TEXT DEFAULT 'شركاء النجاح والشراكات المؤسسية'");
  ensureColumn('card_designs', 'back_slogan_ar', "TEXT DEFAULT 'معاً لمستقبل رقمي آمن'");
  ensureColumn('card_designs', 'extra_rows_json', "TEXT DEFAULT '[]'");

  // Extended certificate fields for trainings, workshops, periodic courses & uploaded official certificates
  ensureColumn('certificates', 'activity_type', "TEXT DEFAULT 'training'");
  ensureColumn('certificates', 'training_id', 'INTEGER');
  ensureColumn('certificates', 'event_id', 'INTEGER');
  ensureColumn('certificates', 'hours_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('certificates', 'grade_ar', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'title_ar', "TEXT DEFAULT 'شهادة إتمام وتقدير رسمية'");
  ensureColumn('certificates', 'subtitle_ar', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'body_text_ar', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'primary_color', "TEXT DEFAULT '#0A192F'");
  ensureColumn('certificates', 'accent_color', "TEXT DEFAULT '#06B6D4'");
  ensureColumn('certificates', 'certificate_image_url', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'certificate_image_mime', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'training_title_snapshot', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'training_date_snapshot', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'organizer_snapshot', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'status_reason', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'is_published', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('certificates', 'updated_by', "TEXT DEFAULT ''");
  ensureColumn('certificates', 'updated_at', "TEXT DEFAULT ''");

  // Offline/Hybrid location, Google Maps link, organizer & uploaded official certificate file for trainings
  ensureColumn('events', 'attendance_mode', "TEXT NOT NULL DEFAULT 'onsite'");
  ensureColumn('events', 'location_url', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'location', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'location_url', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'organizer_ar', "TEXT DEFAULT 'مبادرة جيل رقمي آمن'");
  ensureColumn('trainings', 'certificate_image_url', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'certificate_image_mime', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'certificate_file_name', "TEXT DEFAULT ''");
  ensureColumn('trainings', 'certificate_uploaded_at', "TEXT DEFAULT ''");
  ensureColumn('projects', 'attendance_mode', "TEXT NOT NULL DEFAULT 'onsite'");
  ensureColumn('projects', 'location', "TEXT DEFAULT ''");
  ensureColumn('projects', 'location_url', "TEXT DEFAULT ''");
  ensureColumn('projects', 'external_url', "TEXT DEFAULT ''");

  // Extended institutional 13-committee system, Google Join Form answers & org hierarchy columns
  ensureColumn('committees', 'objectives_ar', "TEXT DEFAULT ''");
  ensureColumn('committees', 'objectives_en', "TEXT DEFAULT ''");
  ensureColumn('committees', 'skills_ar', "TEXT DEFAULT '[]'");
  ensureColumn('committees', 'skills_en', "TEXT DEFAULT '[]'");
  ensureColumn('committees', 'conditions_ar', "TEXT DEFAULT ''");
  ensureColumn('committees', 'conditions_en', "TEXT DEFAULT ''");
  ensureColumn('committees', 'icon_key', "TEXT DEFAULT 'layers'");
  ensureColumn('committees', 'unit_type', "TEXT DEFAULT 'committee'");
  ensureColumn('committees', 'requires_governorate', "TEXT DEFAULT ''");
  ensureColumn('committees', 'requires_trainer_cert', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('committees', 'is_admin_structure', 'INTEGER NOT NULL DEFAULT 0');

  ensureColumn('membership_applications', 'age', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'academic_year', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'self_intro', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'join_motivation', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'initiative_impression', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'learning_goals', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'committee_experience', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'can_commit', "TEXT DEFAULT 'نعم'");
  ensureColumn('membership_applications', 'weekly_hours', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'prev_entity_experience', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'conflict_handling', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'unique_strength', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'inquiries', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'desired_admin_role', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'trainer_certificate_url', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'is_certified_trainer', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('membership_applications', 'cert_issuer', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'cert_number', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'training_specialization', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'trainer_request_status', "TEXT DEFAULT 'none'");
  ensureColumn('membership_applications', 'trainer_review_notes', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'is_archived', 'INTEGER NOT NULL DEFAULT 0');

  ensureColumn('members', 'age', "TEXT DEFAULT ''");
  ensureColumn('members', 'academic_year', "TEXT DEFAULT ''");
  ensureColumn('members', 'self_intro', "TEXT DEFAULT ''");
  ensureColumn('members', 'join_motivation', "TEXT DEFAULT ''");
  ensureColumn('members', 'learning_goals', "TEXT DEFAULT ''");
  ensureColumn('members', 'experiences', "TEXT DEFAULT ''");
  ensureColumn('members', 'skills', "TEXT DEFAULT ''");
  ensureColumn('members', 'weekly_hours', "TEXT DEFAULT ''");
  ensureColumn('members', 'unique_strength', "TEXT DEFAULT ''");
  ensureColumn('members', 'committee_role', "TEXT DEFAULT 'committee_member'");
  ensureColumn('members', 'approved_admin_role', "TEXT DEFAULT ''");
  ensureColumn('members', 'pending_avatar_url', "TEXT DEFAULT ''");
  ensureColumn('members', 'avatar_approval_status', "TEXT DEFAULT 'approved'");
  ensureColumn('members', 'avatar_review_notes', "TEXT DEFAULT ''");
  ensureColumn('notifications', 'link_tab', "TEXT DEFAULT ''");
  ensureColumn('notifications', 'link_url', "TEXT DEFAULT ''");
  ensureColumn('notifications', 'dedup_key', "TEXT DEFAULT ''");
  ensureColumn('contact_messages', 'request_type', "TEXT DEFAULT 'contact'");
  db.exec('CREATE INDEX IF NOT EXISTS idx_notifications_dedup ON notifications(dedup_key)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_site_updates_pub ON site_updates(is_published, published_at DESC)');
  ensureColumn('members', 'avatar_reviewed_by', "TEXT DEFAULT ''");
  ensureColumn('members', 'avatar_reviewed_at', "TEXT DEFAULT ''");
  ensureColumn('members', 'is_certified_trainer', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('members', 'trainer_request_status', "TEXT DEFAULT 'none'");
  ensureColumn('members', 'trainer_certificate_url', "TEXT DEFAULT ''");
  ensureColumn('members', 'trainer_review_notes', "TEXT DEFAULT ''");
  ensureColumn('members', 'cert_issuer', "TEXT DEFAULT ''");
  ensureColumn('members', 'cert_number', "TEXT DEFAULT ''");
  ensureColumn('members', 'training_specialization', "TEXT DEFAULT ''");
  ensureColumn('members', 'archived_at', "TEXT DEFAULT ''");
  ensureColumn('members', 'archived_by', "TEXT DEFAULT ''");
  ensureColumn('members', 'archive_reason', "TEXT DEFAULT ''");

  ensureColumn('membership_cards', 'archived_at', "TEXT DEFAULT ''");
  ensureColumn('membership_cards', 'archived_by', "TEXT DEFAULT ''");
  ensureColumn('membership_cards', 'archive_reason', "TEXT DEFAULT ''");
  ensureColumn('membership_cards', 'card_version', 'INTEGER NOT NULL DEFAULT 2');
  ensureColumn('membership_cards', 'template_version', "TEXT NOT NULL DEFAULT 'official_v2'");
  ensureColumn('membership_cards', 'suspend_reason', "TEXT DEFAULT ''");
  ensureColumn('membership_cards', 'updated_at', "TEXT DEFAULT ''");

  ensureColumn('admins', 'committee_id', 'INTEGER');
  ensureColumn('admins', 'scope_type', "TEXT DEFAULT 'global'");

  // Brevo API & Full Newsletter Publishing Engine extensions
  ensureColumn('newsletter_subscribers', 'list_ids_json', `TEXT NOT NULL DEFAULT '["gds-newsletter"]'`);
  ensureColumn('newsletter_subscribers', 'brevo_contact_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_subscribers', 'last_synced_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_subscribers', 'bounce_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('newsletter_subscribers', 'last_event_type', "TEXT NOT NULL DEFAULT ''");

  ensureColumn('newsletter_campaigns', 'campaign_mode', "TEXT NOT NULL DEFAULT 'auto'");
  ensureColumn('newsletter_campaigns', 'subject', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_campaigns', 'preview_text', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_campaigns', 'html_content', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_campaigns', 'list_ids_json', `TEXT NOT NULL DEFAULT '["gds-newsletter"]'`);
  ensureColumn('newsletter_campaigns', 'brevo_campaign_id', 'INTEGER');
  ensureColumn('newsletter_campaigns', 'scheduled_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_campaigns', 'delivered_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('newsletter_campaigns', 'bounced_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('newsletter_campaigns', 'opened_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('newsletter_campaigns', 'clicked_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('newsletter_campaigns', 'unsubscribed_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('newsletter_campaigns', 'sender_email', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_campaigns', 'sender_name', "TEXT NOT NULL DEFAULT ''");

  ensureColumn('newsletter_deliveries', 'delivered_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_deliveries', 'bounced_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_deliveries', 'bounce_type', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_deliveries', 'opened_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_deliveries', 'clicked_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_deliveries', 'unsubscribed_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('newsletter_deliveries', 'last_webhook_event', "TEXT NOT NULL DEFAULT ''");

  // 7-step join & membership system additive columns (zero destructive changes)
  ensureColumn('membership_applications', 'marital_status', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'detailed_address', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'education_status', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'current_job', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'employer', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'volunteer_activities', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'community_participations', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'training_courses', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'portfolio_url', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'expected_contribution', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'birth_governorate', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'national_id_masked', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'id_verification_status', "TEXT DEFAULT 'format_verified_unverified_gov'");
  ensureColumn('membership_applications', 'privacy_consent', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('membership_applications', 'privacy_consent_at', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'data_accuracy_declaration', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('membership_applications', 'rejection_reason', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'additional_notes', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'submission_idempotency_key', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'updated_at', "TEXT DEFAULT ''");

  ensureColumn('members', 'marital_status', "TEXT DEFAULT ''");
  ensureColumn('members', 'detailed_address', "TEXT DEFAULT ''");
  ensureColumn('members', 'education_status', "TEXT DEFAULT ''");
  ensureColumn('members', 'current_job', "TEXT DEFAULT ''");
  ensureColumn('members', 'employer', "TEXT DEFAULT ''");
  ensureColumn('members', 'birth_governorate', "TEXT DEFAULT ''");
  ensureColumn('members', 'national_id_masked', "TEXT DEFAULT ''");

  // DB-level race-free uniqueness for active National IDs & idempotency keys (ignoring empty historical values)
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_membership_apps_active_nid
      ON membership_applications (national_id_number)
      WHERE COALESCE(is_archived, 0) = 0 AND status != 'rejected' AND COALESCE(national_id_number, '') != '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_members_active_nid
      ON members (national_id_number)
      WHERE status != 'archived' AND COALESCE(national_id_number, '') != '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_membership_apps_idempotency
      ON membership_applications (submission_idempotency_key)
      WHERE COALESCE(submission_idempotency_key, '') != '';
  `);

  // Private encrypted documents & secure password reset tables (additive only)
  db.exec(`
    CREATE TABLE IF NOT EXISTS private_documents (
      id TEXT PRIMARY KEY,
      doc_type TEXT NOT NULL,
      application_id INTEGER,
      member_id INTEGER,
      storage_name TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      upload_session_token TEXT DEFAULT '',
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT,
      deleted_by TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_private_docs_app ON private_documents(application_id);
    CREATE INDEX IF NOT EXISTS idx_private_docs_member ON private_documents(member_id);

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      request_ip TEXT DEFAULT '',
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_pw_reset_user ON password_reset_tokens(user_id);
  `);

  ensureColumn('membership_applications', 'personal_photo_doc_id', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'id_front_doc_id', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'id_back_doc_id', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'docs_review_status', "TEXT DEFAULT 'unreviewed'");
  ensureColumn('membership_applications', 'docs_review_notes', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'docs_reviewed_by', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'docs_reviewed_at', "TEXT DEFAULT ''");
  ensureColumn('membership_applications', 'photo_public_consent', 'INTEGER NOT NULL DEFAULT 0');

  ensureColumn('members', 'personal_photo_doc_id', "TEXT DEFAULT ''");
  ensureColumn('members', 'photo_public_consent', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('members', 'password_updated_at', "TEXT DEFAULT ''");
}

const OFFICIAL_SDG_LOGO = '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
const OFFICIAL_HEKAYET_LOGO = '/assets/aistudio/FB_IMG_1790438684231_64912c2d.jpg';
const OFFICIAL_MOSS_LOGO = '/assets/aistudio/FB_IMG_1792797530698_77e851bd.jpg';
const OFFICIAL_STAMP_LOGO = '/assets/aistudio/file_000000006a4c820a8bb98e0bc0a1a48d_248264a5.png';

function migrateLogosAndDefaults() {
  const replacements: [string, string][] = [
    ['/src/assets/images/official_sdg_logo_1795097552299.jpg', OFFICIAL_SDG_LOGO],
    ['/src/assets/images/official_hekayet_watan_logo_1795097552968.jpg', OFFICIAL_HEKAYET_LOGO],
    ['/src/assets/images/official_moss_logo_1795097553269.jpg', OFFICIAL_MOSS_LOGO],
    ['/src/assets/images/initiative_emblem_logo_1795097420098.jpg', OFFICIAL_SDG_LOGO],
    ['/src/assets/images/hero_digital_safety_1795097420204.jpg', '/assets/images/hero_digital_safety_1795097420204.jpg'],
    ['/src/assets/images/project_community_awareness_1795097420313.jpg', '/assets/images/project_community_awareness_1795097420313.jpg'],
    ['/src/assets/images/training_cybersecurity_cover_1795097420656.jpg', '/assets/images/training_cybersecurity_cover_1795097420656.jpg']
  ];

  for (const [oldUrl, newUrl] of replacements) {
    db.prepare('UPDATE settings SET value = ? WHERE value = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE committees SET logo_url = ? WHERE logo_url = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE partners SET logo_url = ? WHERE logo_url = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE card_logos SET logo_url = ? WHERE logo_url = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE leadership SET avatar_url = ? WHERE avatar_url = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE news SET cover_image = ? WHERE cover_image = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE events SET cover_image = ? WHERE cover_image = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE trainings SET cover_image = ? WHERE cover_image = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE projects SET cover_image = ? WHERE cover_image = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE albums SET cover_image = ? WHERE cover_image = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE gallery SET url = ? WHERE url = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE gallery SET thumbnail_url = ? WHERE thumbnail_url = ?').run(newUrl, oldUrl);
    db.prepare('UPDATE digital_library SET cover_image = ? WHERE cover_image = ?').run(newUrl, oldUrl);
  }

  // Ensure new setting keys exist on existing DBs
  const insertIfMissing = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insertIfMissing.run('umbrella_logo_url', OFFICIAL_HEKAYET_LOGO);
  insertIfMissing.run('ministry_logo_url', OFFICIAL_MOSS_LOGO);
  insertIfMissing.run('ministry_website_url', 'https://www.moss.gov.eg');
  insertIfMissing.run('umbrella_website_url', 'https://hekayetwatan.net');
  insertIfMissing.run('favicon_url', '/icons/logo-192.png');
  insertIfMissing.run('og_image_url', OFFICIAL_SDG_LOGO);
  insertIfMissing.run('home_logo_url', OFFICIAL_SDG_LOGO);
  insertIfMissing.run('auto_issue_card_on_apply', '1');
  insertIfMissing.run('site_url', 'https://generation-digital-safe.ai.studio');
  insertIfMissing.run('youtube_url', '');
  insertIfMissing.run('telegram_url', '');
  insertIfMissing.run('x_url', '');
  insertIfMissing.run('linkedin_url', '');
  insertIfMissing.run('location_url', 'https://maps.app.goo.gl/7YnZ5SLon7hEydpo8');
  insertIfMissing.run('location_address', '');
  insertIfMissing.run('volunteering_open', '1');
  insertIfMissing.run('join_open', '1');
  insertIfMissing.run('newsletter_auto_publish_enabled', '1');
  insertIfMissing.run('newsletter_auto_news_enabled', '1');
  insertIfMissing.run('newsletter_auto_events_enabled', '1');
  insertIfMissing.run('newsletter_auto_list_slug', 'gds-newsletter');
  insertIfMissing.run('newsletter_sender_name', 'مبادرة جيل رقمي آمن');
  insertIfMissing.run('newsletter_sender_email', 'generationdigitalsafe@gmail.com');
  insertIfMissing.run('email', 'generationdigitalsafe@gmail.com');
  insertIfMissing.run('support_email', 'generationdigitalsafe@gmail.com');
  insertIfMissing.run('admin_notification_email', 'generationdigitalsafe@gmail.com');

  // Seed default system mailing lists (preserving any custom lists already created)
  const insList = db.prepare(
    `INSERT OR IGNORE INTO newsletter_lists (slug, name_ar, name_en, description_ar, is_system, is_public, is_active, sort_order)
     VALUES (?, ?, ?, ?, 1, 1, 1, ?)`
  );
  insList.run(
    'gds-newsletter',
    'النشرة البريدية العامة — GDS Newsletter',
    'GDS Newsletter',
    'الأخبار الرسمية، الإعلانات، الدورات التدريبية، والفعاليات المفتوحة للجمهور.',
    1
  );
  insList.run(
    'gds-members',
    'نشرة الأعضاء — GDS Members',
    'GDS Members',
    'تحديثات اللجان الداخلية وفرص المشاركة الخاصة بأعضاء المبادرة (باشتراك وموافقة صريحة).',
    2
  );
  insList.run(
    'gds-trainers',
    'نشرة المدربين المعتمدين — GDS Trainers',
    'GDS Trainers',
    'دعوات تقديم الورش والاعتمادات والحقائب التدريبية لفريق المدربين (باشتراك وموافقة صريحة).',
    3
  );
  insList.run(
    'gds-volunteers',
    'نشرة المتطوعين — GDS Volunteers',
    'GDS Volunteers',
    'الفرص التطوعية الميدانية والتنظيمية والحملات التوعوية (باشتراك وموافقة صريحة).',
    4
  );

  // Ensure site_url never points to temporary preview URLs and remove leftover QA test news
  db.prepare(
    "UPDATE settings SET value = 'https://generation-digital-safe.ai.studio' WHERE key = 'site_url' AND (value = '' OR value LIKE '%ais-dev-%' OR value LIKE '%ais-pre-%')"
  ).run();
  db.prepare("DELETE FROM news WHERE slug = 'qa-share-search-news-0135'").run();

  // Safe one-time backup + idempotent backfill for live site_updates feed from existing real data
  const liveUpdatesMigrationFlag = db.prepare("SELECT value FROM settings WHERE key = 'migration_live_updates_v1'").get();
  if (!liveUpdatesMigrationFlag) {
    try {
      createVerifiedBackupSnapshot('pre_live_updates_v1');
    } catch (backupErr) {
      console.warn('Pre-migration backup notice:', backupErr);
    }

    const upsertUpdate = db.prepare(
      `INSERT INTO site_updates (source_key, update_type, badge_ar, title_ar, title_en, summary_ar, summary_en, image_url, target_url, is_published, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
       ON CONFLICT(source_key) DO NOTHING`
    );

    const existingNews = db.prepare("SELECT id, slug, title_ar, title_en, excerpt_ar, excerpt_en, cover_image, category, published_at FROM news WHERE status = 'published' ORDER BY published_at DESC LIMIT 12").all() as any[];
    for (const n of existingNews) {
      upsertUpdate.run(`news:${n.id}`, 'news', n.category || 'خبر جديد', n.title_ar, n.title_en || '', n.excerpt_ar || '', n.excerpt_en || '', n.cover_image || '', `/news/${encodeURIComponent(n.slug)}`, n.published_at || new Date().toISOString());
    }

    const existingEvents = db.prepare('SELECT id, title_ar, title_en, description_ar, description_en, cover_image, event_date, created_at FROM events ORDER BY event_date DESC LIMIT 8').all() as any[];
    for (const e of existingEvents) {
      upsertUpdate.run(`event:${e.id}`, 'event', 'فعالية', e.title_ar, e.title_en || '', (e.description_ar || '').slice(0, 220), (e.description_en || '').slice(0, 220), e.cover_image || '', `/events/${e.id}`, e.created_at || e.event_date || new Date().toISOString());
    }

    const existingTrainings = db.prepare('SELECT id, title_ar, title_en, summary_ar, description_ar, description_en, cover_image, created_at FROM trainings WHERE COALESCE(is_archived, 0) = 0 AND COALESCE(is_published, 1) = 1 ORDER BY id DESC LIMIT 8').all() as any[];
    for (const tr of existingTrainings) {
      upsertUpdate.run(`training:${tr.id}`, 'training', 'دورة تدريبية', tr.title_ar, tr.title_en || '', (tr.summary_ar || tr.description_ar || '').slice(0, 220), (tr.description_en || '').slice(0, 220), tr.cover_image || '', `/courses/${tr.id}`, tr.created_at || new Date().toISOString());
    }

    const existingPartners = db.prepare('SELECT id, name_ar, name_en, description_ar, description_en, logo_url, created_at FROM partners WHERE is_visible = 1 ORDER BY id DESC LIMIT 6').all() as any[];
    for (const p of existingPartners) {
      upsertUpdate.run(`partner:${p.id}`, 'partner', 'شراكة جديدة', p.name_ar, p.name_en || '', (p.description_ar || '').slice(0, 220), (p.description_en || '').slice(0, 220), p.logo_url || '', `/partners/${p.id}`, p.created_at || new Date().toISOString());
    }

    const existingProjects = db.prepare('SELECT id, title_ar, title_en, description_ar, description_en, share_image_url, cover_image, created_at FROM projects ORDER BY id DESC LIMIT 6').all() as any[];
    for (const pr of existingProjects) {
      upsertUpdate.run(`project:${pr.id}`, 'achievement', 'إنجاز ومشروع', pr.title_ar, pr.title_en || '', (pr.description_ar || '').slice(0, 220), (pr.description_en || '').slice(0, 220), pr.share_image_url || pr.cover_image || '', `/projects/${pr.id}`, pr.created_at || new Date().toISOString());
    }

    const existingLibrary = db.prepare('SELECT id, title_ar, title_en, description_ar, description_en, cover_image, created_at FROM digital_library WHERE is_published = 1 ORDER BY id DESC LIMIT 6').all() as any[];
    for (const lib of existingLibrary) {
      upsertUpdate.run(`library:${lib.id}`, 'library', 'المكتبة الرقمية', lib.title_ar, lib.title_en || '', (lib.description_ar || '').slice(0, 220), (lib.description_en || '').slice(0, 220), lib.cover_image || '', `/library/${lib.id}`, lib.created_at || new Date().toISOString());
    }

    const existingComs = db.prepare('SELECT id, slug, name_ar, name_en, description_ar, description_en, logo_url, created_at FROM committees WHERE is_active = 1 ORDER BY id DESC LIMIT 4').all() as any[];
    for (const c of existingComs) {
      upsertUpdate.run(`committee:${c.id}`, 'committee', 'لجنة متخصصة', c.name_ar, c.name_en || '', (c.description_ar || '').slice(0, 220), (c.description_en || '').slice(0, 220), c.logo_url || '', `/committees/${encodeURIComponent(c.slug)}`, c.created_at || new Date().toISOString());
    }

    db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('migration_live_updates_v1', '1', datetime('now'))").run();
  }

  // Upgrade default favicon_url from raw JPG to 192x192 PNG for Google Search Site Icon compliance
  db.prepare("UPDATE settings SET value = '/icons/logo-192.png' WHERE key = 'favicon_url' AND value = ?").run(OFFICIAL_SDG_LOGO);

  // One-time migration: ensure Ministry of Social Solidarity partner entry has official website URL
  const ministryUrlFlag = db.prepare("SELECT value FROM settings WHERE key = 'migration_ministry_website_v1'").get();
  if (!ministryUrlFlag) {
    db.prepare(
      `UPDATE partners SET website_url = 'https://www.moss.gov.eg'
       WHERE (name_ar LIKE '%التضامن%' OR partner_type = 'government')
         AND (website_url IS NULL OR trim(website_url) = '' OR trim(website_url) = '/')`
    ).run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('migration_ministry_website_v1', '1')").run();
  }

  // One-time migration: ensure Hikayat Watan umbrella URL & partner website point to https://hekayetwatan.net
  const hekayetUrlFlag = db.prepare("SELECT value FROM settings WHERE key = 'migration_hekayetwatan_website_v3'").get();
  if (!hekayetUrlFlag) {
    db.prepare(
      `UPDATE settings SET value = 'https://hekayetwatan.net'
       WHERE key = 'umbrella_website_url'
         AND (value IS NULL OR trim(value) IN ('', '/', '#'))`
    ).run();
    db.prepare(
      `INSERT OR IGNORE INTO settings (key, value) VALUES ('umbrella_website_url', 'https://hekayetwatan.net')`
    ).run();
    db.prepare(
      `UPDATE partners SET website_url = 'https://hekayetwatan.net'
       WHERE (name_ar LIKE '%حكاية وطن%' OR lower(name_en) LIKE '%hikayat%' OR (partner_type = 'umbrella' AND name_ar LIKE '%الاتحاد النوعي%'))
         AND (website_url IS NULL OR trim(website_url) IN ('', '/', '#'))`
    ).run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('migration_hekayetwatan_website_v2', '1')").run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('migration_hekayetwatan_website_v3', '1')").run();
  }

  // One-time migration: ensure existing site_updates point to specific item routes so sharing resolves item-level og:image
  const shareTargetFlag = db.prepare("SELECT value FROM settings WHERE key = 'migration_share_target_urls_v1'").get();
  if (!shareTargetFlag) {
    const genericUpdates = db
      .prepare("SELECT id, source_key, target_url FROM site_updates WHERE source_key LIKE 'partner:%' OR source_key LIKE 'project:%' OR source_key LIKE 'library:%'")
      .all() as { id: number; source_key: string; target_url: string }[];
    const updStmt = db.prepare('UPDATE site_updates SET target_url = ? WHERE id = ?');
    for (const row of genericUpdates) {
      const [kind, rawId] = String(row.source_key || '').split(':');
      const numId = Number(rawId);
      if (!Number.isFinite(numId) || numId <= 0) continue;
      if (kind === 'partner' && (!row.target_url || row.target_url === '/partners' || row.target_url === '/')) {
        updStmt.run(`/partners/${numId}`, row.id);
      } else if (kind === 'project' && (!row.target_url || row.target_url === '/projects' || row.target_url === '/')) {
        updStmt.run(`/projects/${numId}`, row.id);
      } else if (kind === 'library' && (!row.target_url || row.target_url === '/library' || row.target_url === '/')) {
        updStmt.run(`/library/${numId}`, row.id);
      }
    }
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('migration_share_target_urls_v1', '1')").run();
  }

  // One-time migration: remove/hide official stamp from existing card designs per user request
  const stampHiddenFlag = db.prepare("SELECT value FROM settings WHERE key = 'migration_card_stamp_hidden_v1'").get();
  if (!stampHiddenFlag) {
    db.prepare('UPDATE card_designs SET show_stamp = 0').run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('migration_card_stamp_hidden_v1', '1')").run();
  }

  db.prepare('UPDATE card_designs SET stamp_url = ? WHERE stamp_url IS NULL').run(OFFICIAL_STAMP_LOGO);
  db.prepare("UPDATE card_designs SET stamp_position = 'over_signature' WHERE stamp_position IS NULL").run();
  db.prepare("UPDATE card_designs SET whatsapp_number = '01277714301' WHERE whatsapp_number IS NULL").run();

  // Safe one-time migration to Official Card Design v2 & founder naming update (never deletes any card or member)
  const officialCardV2Flag = db.prepare("SELECT value FROM settings WHERE key = 'migration_official_card_v2_2026_12_13'").get();
  if (!officialCardV2Flag) {
    db.prepare(
      `UPDATE card_designs
       SET president_name_ar = 'م. معاذ محمود الشرقاوي',
           founder_label_ar = 'مؤسس المبادرة',
           founder_name_ar = 'م / معاذ محمود الشرقاوي',
           header_title_ar = 'جيل رقمي آمن',
           header_subtitle_ar = 'معاً لمستقبل رقمي آمن',
           side_slogan_ar = 'جيل واع .. مجتمع أكثر أماناً',
           back_slogan_ar = 'معاً لمستقبل رقمي آمن',
           vp_names_ar = ?,
           template_version = 'official_v2',
           updated_at = datetime('now')
       WHERE founder_name_ar IS NULL
          OR trim(founder_name_ar) = ''`
    ).run('أ. أحمد نصار\nأ. أماني عبد الفتاح\nد. داليا نصار');

    // Mark any pre-existing cards prior to this migration as legacy v1 in place (preserved for history/archiving)
    db.prepare(
      `UPDATE membership_cards
       SET card_version = 1, template_version = 'legacy_v1'
       WHERE template_version = 'official_v2' AND created_at < datetime('now', '-5 seconds')`
    ).run();

    db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('migration_official_card_v2_2026_12_13', '1', datetime('now'))").run();
  }

  // Safe migration updating م. معاذ محمود فتحي -> م. معاذ محمود الشرقاوي in card_designs
  const sharkawyNameFlag = db.prepare("SELECT value FROM settings WHERE key = 'migration_president_sharkawy_2026_12_13'").get();
  if (!sharkawyNameFlag) {
    db.prepare(
      `UPDATE card_designs
       SET president_name_ar = CASE
             WHEN president_name_ar LIKE '%معاذ محمود فتحي%' OR president_name_ar LIKE '%الشرقاوي%' THEN 'م. معاذ محمود الشرقاوي'
             ELSE president_name_ar
           END,
           founder_name_ar = CASE
             WHEN founder_name_ar LIKE '%معاذ محمود فتحي%' OR founder_name_ar LIKE '%الشرقاوي%' THEN 'م / معاذ محمود الشرقاوي'
             ELSE founder_name_ar
           END,
           updated_at = datetime('now')
       WHERE president_name_ar LIKE '%معاذ محمود فتحي%'
          OR founder_name_ar LIKE '%معاذ محمود فتحي%'
          OR president_name_ar LIKE '%الشرقاوي%'
          OR founder_name_ar LIKE '%الشرقاوي%'`
    ).run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('migration_president_sharkawy_2026_12_13', '1', datetime('now'))").run();
  }

  // Seed initial Brand Logos manager rows if none exist
  const logoCount = (db.prepare('SELECT COUNT(*) as c FROM brand_logos').get() as { c: number }).c;
  if (logoCount === 0) {
    const insLogo = db.prepare(
      `INSERT INTO brand_logos (title_ar, title_en, role_key, logo_url, alt_text, placement, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insLogo.run(
      'الشعار الرسمي لمبادرة جيل رقمي آمن',
      'Safe Digital Generation Official Logo',
      'main',
      OFFICIAL_SDG_LOGO,
      'شعار مبادرة جيل رقمي آمن — معًا لمستقبل رقمي آمن',
      'header_home_share',
      1
    );
    insLogo.run(
      'شعار الاتحاد النوعي حكاية وطن',
      'Hikayat Watan Community Development Union Logo',
      'umbrella',
      OFFICIAL_HEKAYET_LOGO,
      'شعار الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية حكاية وطن',
      'footer_home_partners',
      2
    );
    insLogo.run(
      'شعار وزارة التضامن الاجتماعي',
      'Ministry of Social Solidarity Logo',
      'ministry',
      OFFICIAL_MOSS_LOGO,
      'شعار وزارة التضامن الاجتماعي — إشهار رقم 1279 لسنة 2025',
      'footer_home_partners',
      3
    );
  }

  // Seed starter dynamic questions for /join if none exist
  const qCount = (db.prepare('SELECT COUNT(*) as c FROM join_questions').get() as { c: number }).c;
  if (qCount === 0) {
    const insQ = db.prepare(
      `INSERT INTO join_questions (question_ar, question_en, field_type, options_json, placeholder_ar, is_required, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    );
    insQ.run(
      'هل لديك خبرة سابقة في العمل التطوعي أو المبادرات الشبابية؟',
      'Do you have previous volunteering or youth initiative experience?',
      'yes_no',
      JSON.stringify(['نعم', 'لا']),
      '',
      1,
      1
    );
    insQ.run(
      'كيف تعرفت على مبادرة جيل رقمي آمن؟',
      'How did you hear about Safe Digital Generation?',
      'select',
      JSON.stringify(['صفحة فيسبوك الرسمية', 'إنستغرام / تيك توك', 'أحد أعضاء المبادرة', 'فعالية أو ندوة بالجامعة', 'أخرى']),
      '',
      0,
      2
    );
  }

  // One-time upgrade for legacy admin permissions_json rows
  const adminRows = db.prepare('SELECT id, role, permissions_json FROM admins').all() as { id: number; role: string; permissions_json: string }[];
  for (const row of adminRows) {
    if (row.role === 'super_admin') continue;
    try {
      const parsed = JSON.parse(row.permissions_json || '[]');
      if (Array.isArray(parsed)) {
        const upgraded = new Set<string>(parsed);
        let changed = false;
        if (!parsed.some((p: string) => p.includes(':create') || p.includes(':edit') || p.includes(':delete') || p === '__granular__')) {
          if (upgraded.has('members')) {
            upgraded.add('members:create');
            upgraded.add('members:edit');
            if (row.role === 'admin') upgraded.add('members:delete');
            changed = true;
          }
          if (upgraded.has('admins')) {
            upgraded.add('admins:create');
            upgraded.add('admins:edit');
            upgraded.add('admins:delete');
            changed = true;
          }
        }
        if ((upgraded.has('settings') || upgraded.has('media')) && !upgraded.has('logos') && !upgraded.has('__granular__')) {
          upgraded.add('logos');
          changed = true;
        }
        if (changed) {
          db.prepare('UPDATE admins SET permissions_json = ? WHERE id = ?').run(JSON.stringify(Array.from(upgraded)), row.id);
        }
      }
    } catch {
      // ignore invalid json
    }
  }

  // Guarded migration: Upgrade to exact 13 official Committees & Teams while preserving IDs 1..9
  const committees13Flag = db.prepare("SELECT value FROM settings WHERE key = 'migration_13_committees_v1'").get();
  if (!committees13Flag) {
    const official13Committees = [
      {
        slug: 'human-resources',
        name_ar: 'إدارة الموارد البشرية',
        name_en: 'Human Resources Department',
        description_ar: 'إدارة الموارد البشرية، متابعة الأعضاء، فرز الطلبات، وبناء فرق العمل داخل المبادرة.',
        description_en: 'Managing human resources, onboarding volunteers, reviewing applications, and tracking member engagement.',
        objectives_ar: 'بناء كوادر شبابية متوازنة وتطوير منظومة استقطاب وتوجيه وتقييم الأعضاء داخل المبادرة.',
        objectives_en: 'Building balanced youth talent and establishing structured onboarding and evaluation.',
        tasks_ar: ['استقبال وفرز طلبات العضوية وتوجيهها للجان', 'إجراء مقابلات القبول وتوزيع المتطوعين', 'متابعة تقارير الأداء والالتزام الأسبوعي', 'تطوير برامج تحفيز وبناء قدرات الأعضاء'],
        tasks_en: ['Screen membership applications and route to committees', 'Conduct onboarding interviews', 'Monitor weekly engagement and performance reports', 'Run internal capacity-building initiatives'],
        skills_ar: ['مهارات التواصل والمقابلات الشخصية', 'التنظيم وإدارة البيانات', 'العمل الجماعي وحل المشكلات', 'كتابة التقارير الدورية'],
        skills_en: ['Interviewing & Communication', 'Data Organization', 'Teamwork', 'Reporting'],
        conditions_ar: 'القدرة على التواصل الموضوعي، الالتزام بساعات العمل الأسبوعية، وحسن التقدير التنظيمي.',
        conditions_en: 'Objective communication, weekly commitment, and strong organizational judgement.',
        icon_key: 'users',
        unit_type: 'committee',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 1
      },
      {
        slug: 'organization',
        name_ar: 'لجنة التنظيم',
        name_en: 'Organization Committee',
        description_ar: 'تنظيم الفعاليات، الأنشطة الميدانية، الندوات، وإدارة الحضور واللوجستيات في مختلف المحافظات.',
        description_en: 'Organizing conferences, field outreach, seminars, logistics, and attendee management.',
        objectives_ar: 'ضمان خروج كافة فعاليات وأنشطة المبادرة بمستوى تنظيمي احترافي ومنضبط.',
        objectives_en: 'Delivering all initiative events with high logistical discipline and professionalism.',
        tasks_ar: ['تخطيط الجداول الزمنية للندوات والمؤتمرات', 'إدارة التسجيل والاستقبال والقاعات الميدانية', 'تجهيز المتطلبات اللوجستية والأمنية للفعاليات', 'التنسيق الميداني مع اللجان والجهات المستضيفة'],
        tasks_en: ['Schedule conferences and field seminars', 'Manage on-site check-in and halls', 'Coordinate logistics and venue setup', 'Liaise with host entities'],
        skills_ar: ['التخطيط الميداني واللوجستي', 'إدارة الوقت والعمل تحت الضغط', 'التواصل السريع والقيادة الميدانية', 'مهارات التعامل مع الجمهور'],
        skills_en: ['Event Logistics', 'Time Management', 'Field Leadership', 'Crowd Coordination'],
        conditions_ar: 'المرونة في العمل الميداني أو أونلاين، والانضباط التام بالمواعيد الزمنية.',
        conditions_en: 'Flexibility for field/online coordination and strict punctuality.',
        icon_key: 'calendar-check',
        unit_type: 'committee',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 2
      },
      {
        slug: 'training-education',
        name_ar: 'لجنة التدريب',
        name_en: 'Training Committee',
        description_ar: 'تقديم التدريبات وورش العمل وبرامج التوعية والتأهيل التقني والمهاري للشباب.',
        description_en: 'Delivering certified training programs, workshops, and technical upskilling tracks.',
        objectives_ar: 'تأهيل الشباب بمسارات تدريبية رفيعة المستوى في الأمن السيبراني والذكاء الاصطناعي والبرمجة والمهارات الرقمية.',
        objectives_en: 'Empowering youth through structured technical and soft-skills curricula.',
        tasks_ar: ['إعداد وتحديث الحقائب التدريبية وفق المسارات', 'تقديم المحاضرات وورش العمل التفاعلية', 'تقييم المتدربين ومراجعة المشروعات والاختبارات', 'الإشراف على جودة المحتوى التدريبي والشهادات'],
        tasks_en: ['Prepare and update course curricula', 'Deliver workshops and lectures', 'Assess trainees and final projects', 'Assure training quality and certification'],
        skills_ar: ['مهارات الإلقاء والتدريب التفاعلي', 'تخصص تقني أو مهاري موثق', 'إعداد الحقائب التدريبية', 'التقييم التربوي'],
        skills_en: ['Public Speaking & Facilitation', 'Verified Domain Expertise', 'Curriculum Design', 'Trainee Assessment'],
        conditions_ar: 'الشرط الأساسي: أن يكون المتقدم مدربًا معتمدًا، مع التحقق من شهادة الاعتماد وخبرته التدريبية قبل اعتماد عضويته كمدرب.',
        conditions_en: 'Mandatory Condition: Applicant must be a certified trainer; accreditation certificate and training history must be verified prior to approval.',
        icon_key: 'graduation-cap',
        unit_type: 'committee',
        requires_governorate: '',
        requires_trainer_cert: 1,
        is_admin_structure: 0,
        sort_order: 3
      },
      {
        slug: 'technology',
        name_ar: 'لجنة التكنولوجيا',
        name_en: 'Technology Committee',
        description_ar: 'دعم المبادرة تقنيًا وتطوير الحلول الرقمية ومواكبة التحول التكنولوجي والأمن السيبراني والذكاء الاصطناعي.',
        description_en: 'Driving technical infrastructure, software development, cybersecurity, and AI solutions.',
        objectives_ar: 'توظيف البرمجة والأمن السيبراني والذكاء الاصطناعي في تطوير منظومة المبادرة ومشروعاتها.',
        objectives_en: 'Leveraging software engineering, cybersecurity, and AI across all initiative operations.',
        tasks_ar: ['تطوير وصيانة الأنظمة والمنصات الرقمية للمبادرة', 'دعم مبادرات البرمجة والأمن السيبراني والذكاء الاصطناعي', 'تأمين البنية الرقمية وحماية بيانات الأعضاء والمتدربين', 'تطوير الأدوات التفاعلية والتقارير الذكية'],
        tasks_en: ['Develop and maintain initiative digital platforms', 'Support coding, cybersecurity, and AI tracks', 'Harden digital infrastructure and data protection', 'Build interactive digital tools'],
        skills_ar: ['تطوير الويب أو البرمجيات', 'أساسيات الأمن السيبراني أو الذكاء الاصطناعي', 'حل المشكلات التقنية', 'إدارة الأنظمة وقواعد البيانات'],
        skills_en: ['Web/Software Development', 'Cybersecurity / AI Fundamentals', 'Technical Troubleshooting', 'Systems & Databases'],
        conditions_ar: 'إلمام عملي بأحد مجالات التكنولوجيا (البرمجة، الأمن السيبراني، الذكاء الاصطناعي، أو الدعم التقني).',
        conditions_en: 'Practical competency in software engineering, cybersecurity, AI, or IT support.',
        icon_key: 'cpu',
        unit_type: 'committee',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 4
      },
      {
        slug: 'public-relations',
        name_ar: 'العلاقات العامة والشراكات',
        name_en: 'Public Relations & Partnerships',
        description_ar: 'التواصل المؤسسي، بناء الشراكات، والتنسيق مع الجهات والهيئات والمؤسسات الداعمة.',
        description_en: 'Institutional communication, protocol coordination, and strategic partnerships.',
        objectives_ar: 'توسيع شبكة الشراكات الرسمية مع الجامعات والمؤسسات الحكومية ومؤسسات المجتمع المدني.',
        objectives_en: 'Expanding formal alliances with universities, ministries, and civic organizations.',
        tasks_ar: ['بناء وإدارة قنوات التواصل مع شركاء النجاح', 'إعداد خطابات التعاون وبروتوكولات الشراكة', 'التمثيل الرسمي للمبادرة في الفعاليات والمؤتمرات', 'التنسيق مع الاتحاد النوعي حكاية وطن والجهات المعنية'],
        tasks_en: ['Build and manage partner relations', 'Draft MoUs and formal outreach', 'Represent the initiative at official forums', 'Coordinate institutional protocols'],
        skills_ar: ['اللباقة والتواصل المؤسسي', 'صياغة المراسلات الرسمية', 'مهارات التفاوض والتمثيل', 'إدارة العلاقات العامة'],
        skills_en: ['Institutional Communication', 'Formal Writing', 'Negotiation', 'Stakeholder Management'],
        conditions_ar: 'إجادة مهارات التواصل الاحترافي والتمثيل المؤسسي والالتزام بالبروتوكول الرسمي للمبادرة.',
        conditions_en: 'Professional communication, institutional representation etiquette, and protocol compliance.',
        icon_key: 'handshake',
        unit_type: 'committee',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 5
      },
      {
        slug: 'media',
        name_ar: 'لجنة التصميم والجرافيك',
        name_en: 'Graphic Design Committee',
        description_ar: 'تصميم الهوية البصرية، الإعلانات، المنشورات، والمواد التوعوية والبصرية للمبادرة.',
        description_en: 'Designing brand visuals, campaign artwork, infographics, and educational print/digital media.',
        objectives_ar: 'توحيد الهوية البصرية الراقية للمبادرة وإنتاج تصاميم رقمية تعبر عن رسالتها التكنولوجية.',
        objectives_en: 'Maintaining consistent institutional branding across all visual outputs.',
        tasks_ar: ['تصميم بوسترات الدورات التدريبية والندوات', 'إنتاج إنفوجرافيك التوعية بالأمن الرقمي', 'تجهيز الهوية البصرية للمؤتمرات والمطبوعات', 'دعم اللجان بالتصاميم اليومية عالية الجودة'],
        tasks_en: ['Design course and event announcements', 'Produce digital safety infographics', 'Prepare print/conference branding', 'Support committees with daily visual assets'],
        skills_ar: ['Photoshop / Illustrator أو Figma', 'الحس الفني والتنسيق الطباعي', 'الالتزام بالهوية البصرية', 'السرعة والدقة في التنفيذ'],
        skills_en: ['Photoshop / Illustrator / Figma', 'Visual Hierarchy & Typography', 'Brand Consistency', 'Timely Execution'],
        conditions_ar: 'تقديم نماذج أعمال (Portfolio) أو خبرة فعلية في التصميم الجرافيكي.',
        conditions_en: 'Demonstrated graphic design skills or portfolio samples.',
        icon_key: 'palette',
        unit_type: 'committee',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 6
      },
      {
        slug: 'marketing',
        name_ar: 'لجنة السوشيال ميديا وكتابة المحتوى',
        name_en: 'Social Media & Content Committee',
        description_ar: 'إدارة المنصات الرقمية، التفاعل، وصياغة ونشر المحتوى التوعوي والإعلامي.',
        description_en: 'Managing social channels, audience engagement, and publishing awareness & campaign copy.',
        objectives_ar: 'تعزيز الحضور الرقمي للمبادرة والوصول الفعال للشباب عبر المنصات الاجتماعية.',
        objectives_en: 'Maximizing digital reach and community engagement across social media platforms.',
        tasks_ar: ['إدارة النشر اليومي على فيسبوك وإنستغرام وتيك توك ولينكدإن', 'صياغة منشورات التوعية الرقمية والتغطيات السريعة', 'متابعة التفاعل والرد على استفسارات الجمهور', 'إعداد خطط المحتوى الشهرية للحملات'],
        tasks_en: ['Manage daily social media publishing', 'Craft campaign and awareness copy', 'Engage with audience inquiries', 'Build monthly editorial calendars'],
        skills_ar: ['كتابة محتوى السوشيال ميديا', 'إدارة الحسابات والجدولة', 'فهم خوارزميات الوصول', 'سلامة اللغة العربية'],
        skills_en: ['Social Copywriting', 'Channel Management', 'Audience Growth', 'Editorial Fluency'],
        conditions_ar: 'إجادة صياغة المحتوى الجذاب والواعي باللغة العربية السليمة وفهم أساسيات إدارة المنصات.',
        conditions_en: 'Strong Arabic copywriting and practical familiarity with social platforms.',
        icon_key: 'share-2',
        unit_type: 'committee',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 7
      },
      {
        slug: 'monitoring-evaluation',
        name_ar: 'لجنة المتابعة والتقييم',
        name_en: 'Monitoring & Evaluation Committee',
        description_ar: 'متابعة تنفيذ الخطط، قياس الأثر، وتقييم الأداء داخل اللجان والمشروعات.',
        description_en: 'Tracking execution milestones, measuring impact, and auditing KPIs across committees.',
        objectives_ar: 'رفع جودة التنفيذ المؤسسي وضمان تحقيق الأهداف الاستراتيجية وفق مؤشرات أداء دقيقة.',
        objectives_en: 'Ensuring institutional quality and impact verification through reliable KPIs.',
        tasks_ar: ['مراجعة مؤشرات أداء اللجان والفعاليات', 'تحليل استبيانات رضا المتدربين والمشاركين', 'إعداد تقارير الأثر والتوصيات الدورية', 'متابعة التزام الأعضاء بخطط العمل'],
        tasks_en: ['Audit committee KPIs', 'Analyze trainee & attendee feedback', 'Draft periodic impact reports', 'Track action-plan milestones'],
        skills_ar: ['التحليل الإحصائي وإعداد التقارير', 'استخدام Excel / نماذج التقييم', 'الدقة والموضوعية', 'التفكير النقدي'],
        skills_en: ['Data Analysis & Reporting', 'Excel / Evaluation Forms', 'Objectivity & Precision', 'Critical Thinking'],
        conditions_ar: 'الدقة العالية في المتابعة والقدرة على تحليل البيانات وكتابة التقارير الموضوعية.',
        conditions_en: 'High attention to detail, data analysis ability, and objective reporting.',
        icon_key: 'clipboard-check',
        unit_type: 'committee',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 8
      },
      {
        slug: 'research-development',
        name_ar: 'لجنة البحث والتطوير',
        name_en: 'Research & Development Committee',
        description_ar: 'إعداد الدراسات، تطوير الأفكار والمبادرات، وتحليل الاحتياجات الرقمية والمجتمعية.',
        description_en: 'Conducting cybersecurity & digital studies, designing new initiatives, and analyzing community needs.',
        objectives_ar: 'ابتكار حلول ومبادرات نوعية مبنية على البحث العلمي وتحليل احتياجات المجتمع الرقمي.',
        objectives_en: 'Designing evidence-based programs grounded in technology and youth needs research.',
        tasks_ar: ['إعداد الأوراق البحثية والأدلة المعرفية الموثقة', 'رصد المستجدات التقنية ومخاطر الفضاء السيبراني', 'تطوير مقترحات المشروعات والمسابقات التكنولوجية', 'تحديث محتوى المكتبة الرقمية بالمراجع المعتمدة'],
        tasks_en: ['Author research briefs and guides', 'Track emerging cyber threats', 'Design new project proposals', 'Curate verified digital library resources'],
        skills_ar: ['البحث العلمي وتوثيق المصادر', 'تحليل الاحتياجات المجتمعية', 'التلخيص وصياغة السياسات', 'الابتكار المؤسسي'],
        skills_en: ['Academic & Field Research', 'Needs Assessment', 'Policy Synthesis', 'Innovation'],
        conditions_ar: 'القدرة على البحث المنهجي والتحليل وتقديم أفكار تطويرية قابلة للتطبيق.',
        conditions_en: 'Systematic research ability and practical innovation mindset.',
        icon_key: 'microscope',
        unit_type: 'committee',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 9
      },
      {
        slug: 'photography',
        name_ar: 'لجنة التصوير',
        name_en: 'Photography & Field Coverage Committee',
        description_ar: 'تغطية الفعاليات والتوثيق الفوتوغرافي والمرئي لأنشطة المبادرة.',
        description_en: 'Photographic and visual field documentation of initiative events and activities.',
        objectives_ar: 'توثيق كافة الندوات والمؤتمرات والأنشطة الميدانية بصور وفيديوهات احترافية عالية الجودة.',
        objectives_en: 'Capturing high-quality visual documentation across all live events and campaigns.',
        tasks_ar: ['التصوير الفوتوغرافي والفيديو للندوات والمؤتمرات', 'معالجة وفرز الصور وأرشفتها في المعرض الرسمي', 'توفير التغطية المرئية الفورية لفريق الإعلام', 'إنتاج مقاطع توثيقية قصيرة للفعاليات'],
        tasks_en: ['Event photography and video capture', 'Photo grading and gallery archiving', 'Immediate visual coverage for media team', 'Short highlight reels'],
        skills_ar: ['التصوير الفوتوغرافي أو الفيديو', 'المونتاج وتعديل الصور', 'تأطير اللقطات والإضاءة', 'الحضور الميداني المنظم'],
        skills_en: ['Photography / Videography', 'Editing & Color Grading', 'Framing & Lighting', 'On-site Discipline'],
        conditions_ar: 'شرط الانضمام: أن يكون المتقدم من محافظة الجيزة فقط لتسهيل التغطية الميدانية المباشرة للفعاليات.',
        conditions_en: 'Mandatory Condition: Applicant must reside in Giza Governorate only to support live field coverage.',
        icon_key: 'camera',
        unit_type: 'committee',
        requires_governorate: 'الجيزة',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 10
      },
      {
        slug: 'administrative-structure',
        name_ar: 'الهيكل الإداري (نواب ومساعدون)',
        name_en: 'Administrative Structure (Deputies & Assistants)',
        description_ar: 'التقديم للعمل ضمن الهيكل التنظيمي كنواب أو مساعدين تحت إشراف الإدارة العليا.',
        description_en: 'Applying for structured deputy and assistant roles under executive board supervision.',
        objectives_ar: 'إعداد صف ثانٍ من القيادات الإدارية والتنظيمية القادرة على دعم رئاسة المبادرة واللجان.',
        objectives_en: 'Developing a capable second tier of executive deputies and administrative assistants.',
        tasks_ar: ['معاونة قيادات المبادرة واللجان في متابعة التكليفات', 'تنظيم الاجتماعات الإدارية ومحاضر الجلسات', 'تنسيق الاتصال بين الإدارات المختلفة', 'رفع تقارير المتابعة للإدارة العليا'],
        tasks_en: ['Assist executive and committee leaders', 'Organize administrative meetings and minutes', 'Coordinate cross-departmental follow-up', 'Report progress to upper management'],
        skills_ar: ['القيادة والتنسيق الإداري', 'إعداد المحاضر والتقارير', 'الانضباط والالتزام العالي', 'المتابعة الدقيقة'],
        skills_en: ['Administrative Coordination', 'Meeting Minutes & Reports', 'High Discipline', 'Follow-through'],
        conditions_ar: 'ملاحظة أمنية وتنظيمية: التقديم في هذا المسار لا يمنح صلاحيات إدارية تلقائيًا، ويخضع لمراجعة وموافقة الإدارة العليا.',
        conditions_en: 'Governance Notice: Applying here never grants automatic admin privileges; all roles require executive approval.',
        icon_key: 'shield-check',
        unit_type: 'admin_structure',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 1,
        sort_order: 11
      },
      {
        slug: 'presentations-content',
        name_ar: 'إعداد العروض التقديمية والمحتوى',
        name_en: 'Presentations & Educational Content Team',
        description_ar: 'تصميم العروض التقديمية الاحترافية وإعداد الحقائب والمواد التوضيحية للورش والمحاضرات.',
        description_en: 'Crafting executive presentations, visual slide decks, and workshop briefing materials.',
        objectives_ar: 'الارتقاء بجودة العروض التقديمية المستخدمة في المؤتمرات والدورات التدريبية.',
        objectives_en: 'Elevating the visual and structural quality of all conference and course slide decks.',
        tasks_ar: ['تصميم شرائح PowerPoint وCanva وGoogle Slides باحترافية', 'تحويل المادة العلمية إلى عروض بصرية مبسطة', 'مواءمة جميع العروض مع الهوية البصرية للمبادرة', 'دعم المحاضرين والمدربين قبل الفعاليات'],
        tasks_en: ['Build polished slide decks', 'Convert technical briefs into visual flows', 'Align slides with institutional branding', 'Support speakers prior to events'],
        skills_ar: ['PowerPoint / Canva / Google Slides', 'تلخيص الأفكار البصرية', 'تنظيم الشرائح والبيانات', 'الالتزام بالمواعيد'],
        skills_en: ['PowerPoint / Canva / Slides', 'Visual Storytelling', 'Information Architecture', 'Deadline Reliability'],
        conditions_ar: 'القدرة على تصميم عروض تقديمية منظمة وخالية من الازدحام النصي وفق الهوية المؤسسية.',
        conditions_en: 'Ability to design clean, structured, non-cluttered institutional presentations.',
        icon_key: 'presentation',
        unit_type: 'team',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 12
      },
      {
        slug: 'content-writing',
        name_ar: 'كتابة المحتوى',
        name_en: 'Content Writing Team',
        description_ar: 'كتابة المقالات، البيانات، النصوص التوعوية، والمواد العلمية والإعلامية.',
        description_en: 'Authoring articles, institutional statements, awareness scripts, and educational guides.',
        objectives_ar: 'إنتاج محتوى معرفي وتوعوي رصين يدعم رسالة المبادرة في الأمن الرقمي والتكنولوجيا.',
        objectives_en: 'Producing accurate, engaging Arabic and English awareness and editorial content.',
        tasks_ar: ['كتابة المقالات التقنية والتوعوية للموقع والمكتبة الرقمية', 'صياغة البيانات الرسمية والتغطيات الصحفية', 'إعداد سيناريوهات الفيديوهات والحملات التوعوية', 'التدقيق اللغوي وتحرير المواد المنشورة'],
        tasks_en: ['Write awareness and tech articles', 'Draft official press releases', 'Script educational video reels', 'Proofread and edit publications'],
        skills_ar: ['إتقان اللغة العربية والكتابة الإبداعية', 'البحث وتبسيط المفاهيم التقنية', 'التحرير والتدقيق اللغوي', 'الصياغة المؤسسية'],
        skills_en: ['Fluent Arabic & Editorial Writing', 'Simplifying Tech Concepts', 'Proofreading', 'Institutional Tone'],
        conditions_ar: 'سلامة اللغة العربية والقدرة على الصياغة البحثية أو التوعوية الرصينة دون أخطاء إملائية.',
        conditions_en: 'Strong command of Arabic grammar and accurate, error-free editorial writing.',
        icon_key: 'pen-tool',
        unit_type: 'team',
        requires_governorate: '',
        requires_trainer_cert: 0,
        is_admin_structure: 0,
        sort_order: 13
      }
    ];

    const findBySlug = db.prepare('SELECT id FROM committees WHERE slug = ?');
    const updateById = db.prepare(
      `UPDATE committees
       SET name_ar = ?, name_en = ?, description_ar = ?, description_en = ?,
           objectives_ar = ?, objectives_en = ?, tasks_ar = ?, tasks_en = ?,
           skills_ar = ?, skills_en = ?, conditions_ar = ?, conditions_en = ?,
           icon_key = ?, unit_type = ?, requires_governorate = ?,
           requires_trainer_cert = ?, is_admin_structure = ?, sort_order = ?, is_active = 1
       WHERE id = ?`
    );
    const insertNew = db.prepare(
      `INSERT INTO committees (
         slug, name_ar, name_en, logo_url, description_ar, description_en,
         objectives_ar, objectives_en, tasks_ar, tasks_en,
         skills_ar, skills_en, conditions_ar, conditions_en,
         icon_key, unit_type, requires_governorate, requires_trainer_cert,
         is_admin_structure, head_name, head_title, sort_order, is_active
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'رئيس اللجنة', ?, 1)`
    );

    for (const c of official13Committees) {
      const existing = findBySlug.get(c.slug) as { id: number } | undefined;
      if (existing) {
        updateById.run(
          c.name_ar,
          c.name_en,
          c.description_ar,
          c.description_en,
          c.objectives_ar,
          c.objectives_en,
          JSON.stringify(c.tasks_ar),
          JSON.stringify(c.tasks_en),
          JSON.stringify(c.skills_ar),
          JSON.stringify(c.skills_en),
          c.conditions_ar,
          c.conditions_en,
          c.icon_key,
          c.unit_type,
          c.requires_governorate,
          c.requires_trainer_cert,
          c.is_admin_structure,
          c.sort_order,
          existing.id
        );
      } else {
        insertNew.run(
          c.slug,
          c.name_ar,
          c.name_en,
          OFFICIAL_SDG_LOGO,
          c.description_ar,
          c.description_en,
          c.objectives_ar,
          c.objectives_en,
          JSON.stringify(c.tasks_ar),
          JSON.stringify(c.tasks_en),
          JSON.stringify(c.skills_ar),
          JSON.stringify(c.skills_en),
          c.conditions_ar,
          c.conditions_en,
          c.icon_key,
          c.unit_type,
          c.requires_governorate,
          c.requires_trainer_cert,
          c.is_admin_structure,
          c.sort_order
        );
      }
    }
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('migration_13_committees_v1', '1')").run();
  }

  // Guarded migration: Photography committee join requirement is Giza Governorate only
  const photoGizaFlag = db.prepare("SELECT value FROM settings WHERE key = 'migration_photography_giza_v1'").get();
  if (!photoGizaFlag) {
    db.prepare(
      `UPDATE committees
       SET conditions_ar = ?, conditions_en = ?, requires_governorate = ?
       WHERE slug = 'photography'`
    ).run(
      'شرط الانضمام: أن يكون المتقدم من محافظة الجيزة فقط لتسهيل التغطية الميدانية المباشرة للفعاليات.',
      'Mandatory Condition: Applicant must reside in Giza Governorate only to support live field coverage.',
      'الجيزة'
    );
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('migration_photography_giza_v1', '1')").run();
  }

  // Guarded migration: Strict approval gating (never auto-approve join applications) + Official 8 values & 7 tracks
  const approvalGatingFlag = db.prepare("SELECT value FROM settings WHERE key = 'migration_approval_gating_v1'").get();
  if (!approvalGatingFlag) {
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('auto_issue_card_on_apply', '0')").run();
    const officialValues = [
      { title_ar: 'الأمانة والصدق', title_en: 'Integrity & Honesty', desc_ar: 'الالتزام بالمصداقية والشفافية وحماية البيانات في كل تعاملاتنا.' },
      { title_ar: 'المسؤولية', title_en: 'Responsibility', desc_ar: 'تحمل المسؤولية المجتمعية والتقنية تجاه الشباب والمجتمع.' },
      { title_ar: 'الاحترام المتبادل', title_en: 'Mutual Respect', desc_ar: 'ترسيخ بيئة آمنة قائمة على التقدير وقبول التنوع.' },
      { title_ar: 'العمل الجماعي والتعاون', title_en: 'Teamwork & Collaboration', desc_ar: 'تكامل الجهود بين اللجان والفرق لتحقيق الأثر المستدام.' },
      { title_ar: 'الالتزام والانضباط', title_en: 'Commitment & Discipline', desc_ar: 'احترام المواعيد والخطط التنفيذية ومعايير الجودة.' },
      { title_ar: 'المبادرة والإبداع', title_en: 'Initiative & Creativity', desc_ar: 'تشجيع الحلول المبتكرة والمشروعات التكنولوجية الرائدة.' },
      { title_ar: 'التطوير المستمر', title_en: 'Continuous Growth', desc_ar: 'مواكبة مستجدات الأمن السيبراني والذكاء الاصطناعي والمهارات الرقمية.' },
      { title_ar: 'خدمة المجتمع', title_en: 'Community Service', desc_ar: 'تسخير التكنولوجيا لخدمة الأسرة والشباب وبناء مجتمع رقمي آمن.' }
    ];
    const officialTracks = [
      { title_ar: 'تنمية المهارات القيادية', title_en: 'Leadership Development', desc_ar: 'إعداد قيادات شبابية قادرة على الإدارة والتخطيط وصناعة القرار.' },
      { title_ar: 'التدريب والتثقيف', title_en: 'Training & Awareness', desc_ar: 'تأهيل الكوادر عبر ورش ودورات متخصصة في الأمان الرقمي والتكنولوجيا.' },
      { title_ar: 'الأعمال الإدارية', title_en: 'Administrative Operations', desc_ar: 'تنظيم اللجان وإدارة الموارد البشرية والتوثيق المؤسسي.' },
      { title_ar: 'العمل التطوعي', title_en: 'Volunteering', desc_ar: 'توجيه طاقات الشباب لخدمة المجتمع وبناء المبادرات الهادفة.' },
      { title_ar: 'العمل على أرض الواقع', title_en: 'On-Site Fieldwork', desc_ar: 'تنفيذ القوافل التوعوية والندوات بالمدارس والجامعات ومراكز الشباب.' },
      { title_ar: 'العمل التفاعلي عبر الإنترنت', title_en: 'Online Interactive Outreach', desc_ar: 'إدارة الحملات الرقمية والندوات الافتراضية وبرامج التعلم عن بُعد.' },
      { title_ar: 'الأنشطة الطلابية والفعاليات والمحاضرات', title_en: 'Student Activities, Events & Lectures', desc_ar: 'تنظيم الملتقيات والمؤتمرات والأنشطة التفاعلية للطلاب.' }
    ];
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('values_json', ?)").run(JSON.stringify(officialValues));
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('tracks_json', ?)").run(JSON.stringify(officialTracks));
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('migration_approval_gating_v1', '1')").run();
  }

  // Guarded migration: Rename standalone 'جيل رقمي آمن' branding to 'مبادرة جيل رقمي آمن'
  const mobadraBrandFlag = db.prepare("SELECT value FROM settings WHERE key = 'migration_brand_name_mobadra_v1'").get();
  if (!mobadraBrandFlag) {
    db.prepare("UPDATE settings SET value = 'مبادرة جيل رقمي آمن' WHERE key = 'site_name_ar' AND value = 'جيل رقمي آمن'").run();
    db.prepare(
      "UPDATE settings SET value = 'مبادرة جيل رقمي آمن — معًا لمستقبل رقمي آمن | SAFE DIGITAL GENERATION' WHERE key = 'seo_title' AND value = 'جيل رقمي آمن — معًا لمستقبل رقمي آمن | SAFE DIGITAL GENERATION'"
    ).run();
    db.prepare(
      "UPDATE card_designs SET header_title_ar = 'مبادرة جيل رقمي آمن' WHERE header_title_ar = 'جيل رقمي آمن'"
    ).run();
    db.prepare(
      "UPDATE card_designs SET name = 'التصميم الرسمي المعتمد — مبادرة جيل رقمي آمن' WHERE name = 'التصميم الرسمي المعتمد — جيل رقمي آمن'"
    ).run();
    db.prepare(
      "UPDATE users SET name = 'المدير العام — مبادرة جيل رقمي آمن' WHERE name = 'المدير العام — جيل رقمي آمن'"
    ).run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('migration_brand_name_mobadra_v1', '1')").run();
  }
}

function seedInitialData() {
  const existingSetting = db.prepare('SELECT key FROM settings LIMIT 1').get();
  if (existingSetting) {
    // Optional env-based initial admin bootstrap if not yet present
    ensureEnvAdmin();
    return;
  }

  const defaultSettings: Record<string, string> = {
    site_name_ar: 'مبادرة جيل رقمي آمن',
    site_name_en: 'SAFE DIGITAL GENERATION',
    site_slogan_ar: 'معًا لمستقبل رقمي آمن',
    site_slogan_en: 'Together for a Safe Digital Future',
    umbrella_text_ar:
      'تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي',
    umbrella_text_en:
      'Under the umbrella of the Specific Union of Associations Working in Community Development (Hikayat Watan) — Registered No. 1279 of 2025 at the Ministry of Social Solidarity',
    email: 'generationdigitalsafe@gmail.com',
    phone: '01277714301',
    facebook_url: 'https://www.facebook.com/generation.digital.safe',
    instagram_url: 'https://www.instagram.com/generation.digital.safe/',
    tiktok_url: 'https://www.tiktok.com/@generation.digital.safe',
    location_url: 'https://maps.app.goo.gl/7YnZ5SLon7hEydpo8',
    location_address: '',
    logo_url: OFFICIAL_SDG_LOGO,
    umbrella_logo_url: OFFICIAL_HEKAYET_LOGO,
    ministry_logo_url: OFFICIAL_MOSS_LOGO,
    ministry_website_url: 'https://www.moss.gov.eg',
    umbrella_website_url: 'https://hekayetwatan.net',
    site_url: 'https://generation-digital-safe.ai.studio',
    auto_issue_card_on_apply: '1',
    hero_image_url: '/src/assets/images/hero_digital_safety_1795097420204.jpg',
    primary_color: '#1d4ed8',
    navy_color: '#0a192f',
    cyan_color: '#06b6d4',
    accent_color: '#0ea5e9',
    marquee_enabled: 'true',
    marquee_speed: '28',
    marquee_direction: 'rtl',
    marquee_color_mode: 'color',
    founded_year: '2025',
    about_summary_ar:
      'مبادرة شبابية تكنولوجية ومجتمعية رائدة تهدف إلى بناء جيل واعٍ رقميًا ومحصّن ضد المخاطر السيبرانية، وقادر على توظيف أدوات البرمجة والذكاء الاصطناعي والتقنيات الحديثة في التنمية المستدامة وخدمة المجتمع.',
    about_summary_en:
      'A pioneering youth technological and community initiative dedicated to building a digitally aware generation resilient against cyber threats, empowered in programming, artificial intelligence, and digital citizenship.',
    vision_ar:
      'مجتمع مصري وعربي آمن رقميًا، يقوده شباب مبدع ومتمكن تكنولوجيًا يوظف الذكاء الاصطناعي والأمن السيبراني لبناء مستقبل مستدام.',
    vision_en:
      'A digitally safe Egyptian and Arab society led by technologically proficient youth leveraging AI and cybersecurity for sustainable development.',
    mission_ar:
      'نشر الوعي بالأمن الرقمي ومكافحة العنف الإلكتروني وتأهيل الشباب بمسارات تدريبية متخصصة في البرمجة والذكاء الاصطناعي والأمن السيبراني وريادة الأعمال الرقمية تحت مظلة مجتمعية رسمية.',
    mission_en:
      'Spreading digital safety awareness, combating cyber violence, and empowering youth through specialized training tracks in programming, AI, cybersecurity, and digital entrepreneurship.',
    values_json: JSON.stringify([
      { title_ar: 'الأمانة الرقمية', title_en: 'Digital Integrity', desc_ar: 'الالتزام بأخلاقيات التكنولوجيا وحماية الخصوصية.' },
      { title_ar: 'التمكين الشبابي', title_en: 'Youth Empowerment', desc_ar: 'صناعة قيادات شابة قادرة على الابتكار والتأثير.' },
      { title_ar: 'الشراكة المجتمعية', title_en: 'Civic Partnership', desc_ar: 'التكامل مع مؤسسات الدولة والمجتمع المدني.' },
      { title_ar: 'التعلم المستمر', title_en: 'Continuous Learning', desc_ar: 'مواكبة التطورات المتسارعة في الأمن السيبراني والذكاء الاصطناعي.' }
    ]),
    goals_json: JSON.stringify([
      { title_ar: 'نشر الوعي بالأمن الرقمي', title_en: 'Promote Digital Security Awareness' },
      { title_ar: 'تعزيز الاستخدام الآمن للتكنولوجيا', title_en: 'Encourage Safe Technology Usage' },
      { title_ar: 'التوعية بالعنف الرقمي والتنمر الإلكتروني', title_en: 'Combat Cyber Violence & Cyberbullying' },
      { title_ar: 'نشر ثقافة الأمن السيبراني', title_en: 'Foster Cybersecurity Culture' },
      { title_ar: 'دعم الشباب في تعلم البرمجة', title_en: 'Support Youth in Learning Programming' },
      { title_ar: 'نشر ثقافة الذكاء الاصطناعي', title_en: 'Advance AI Literacy' },
      { title_ar: 'تنمية المهارات الرقمية', title_en: 'Develop Digital Skills' },
      { title_ar: 'دعم الابتكار', title_en: 'Support Technological Innovation' },
      { title_ar: 'إعداد الشباب لسوق العمل', title_en: 'Prepare Youth for the Labor Market' },
      { title_ar: 'تعزيز المواطنة الرقمية', title_en: 'Strengthen Digital Citizenship' },
      { title_ar: 'تنفيذ برامج تدريبية وتوعوية', title_en: 'Deliver Training & Awareness Programs' },
      { title_ar: 'بناء مجتمع رقمي آمن', title_en: 'Build a Safe Digital Community' }
    ]),
    seo_title: 'مبادرة جيل رقمي آمن — معًا لمستقبل رقمي آمن | SAFE DIGITAL GENERATION',
    seo_description:
      'المنصة الرسمية لمبادرة جيل رقمي آمن تحت مظلة الاتحاد النوعي حكاية وطن (1279 لسنة 2025) بوزارة التضامن الاجتماعي.',
    gsc_verification: ''
  };

  const insertSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }

  // Official 9 Committees
  const committees = [
    {
      slug: 'human-resources',
      name_ar: 'لجنة الموارد البشرية',
      name_en: 'Human Resources Committee',
      description_ar: 'تختص باستقطاب المتطوعين وإدارة شؤون الأعضاء وتقييم الأداء وتنمية القدرات البشرية داخل المبادرة.',
      description_en: 'Responsible for volunteer recruitment, member onboarding, performance evaluation, and talent development.',
      tasks_ar: JSON.stringify(['استقبال وتقييم طلبات العضوية الجديدة', 'توزيع الأعضاء على اللجان وفق المهارات', 'متابعة التزام وتفاعل المتطوعين', 'تنظيم خطط بناء القدرات الداخلية']),
      sort_order: 1
    },
    {
      slug: 'organization',
      name_ar: 'لجنة التنظيم',
      name_en: 'Organization Committee',
      description_ar: 'تتولى التخطيط اللوجستي وتنظيم الفعاليات والمؤتمرات والندوات وورش العمل الميدانية والرقمية.',
      description_en: 'Handles logistical planning and execution of seminars, workshops, conferences, and awareness campaigns.',
      tasks_ar: JSON.stringify(['إعداد خطط التنظيم اللوجستي للفعاليات', 'إدارة القاعات والاستقبال والتسجيل الميداني', 'التنسيق مع اللجان لضمان سير الأنشطة', 'تأمين التجهيزات التقنية للورش']),
      sort_order: 2
    },
    {
      slug: 'training-education',
      name_ar: 'لجنة التدريب والتثقيف',
      name_en: 'Training & Education Committee',
      description_ar: 'تصمم وتنفذ الحقائب التدريبية والورش التوعوية في الأمن السيبراني والذكاء الاصطناعي والمواطنة الرقمية.',
      description_en: 'Designs and delivers training curricula and awareness workshops in cybersecurity, AI, and digital safety.',
      tasks_ar: JSON.stringify(['إعداد المناهج والأدلة التوعوية', 'تنسيق الدورات التدريبية والمدربين', 'تطوير اختبارات التقييم وإصدار الشهادات', 'عقد ندوات التثقيف الرقمي بالمدارس والجامعات']),
      sort_order: 3
    },
    {
      slug: 'technology',
      name_ar: 'لجنة التكنولوجيا',
      name_en: 'Technology Committee',
      description_ar: 'تقود البنية التقنية للمبادرة وتطوير المنصات الرقمية وأدوات الحماية ومبادرات البرمجة والذكاء الاصطناعي.',
      description_en: 'Leads technical infrastructure, digital platforms, cybersecurity tooling, and coding initiatives.',
      tasks_ar: JSON.stringify(['تطوير وصيانة المنصة الإلكترونية', 'تقديم الدعم الفني والأمني للمبادرة', 'قيادة مسارات البرمجة والأمن السيبراني', 'تطوير أدوات التوعية الرقمية التفاعلية']),
      sort_order: 4
    },
    {
      slug: 'public-relations',
      name_ar: 'لجنة العلاقات العامة',
      name_en: 'Public Relations Committee',
      description_ar: 'تبني جسور التعاون مع المؤسسات الحكومية والجمعيات الأهلية والجامعات وشركاء النجاح.',
      description_en: 'Builds partnerships with civic institutions, universities, NGOs, and institutional supporters.',
      tasks_ar: JSON.stringify(['التواصل مع الجهات الشريكة والداعمة', 'التنسيق المؤسسي تحت مظلة اتحاد حكاية وطن', 'تمثيل المبادرة في المحافل والملتقيات', 'توقيع بروتوكولات التعاون المشترك']),
      sort_order: 5
    },
    {
      slug: 'media',
      name_ar: 'لجنة الميديا',
      name_en: 'Media Committee',
      description_ar: 'تنتج المحتوى المرئي والتصاميم التوعوية والتغطية الإعلامية والتصوير الاحترافي لجميع أنشطة المبادرة.',
      description_en: 'Produces visual content, awareness graphics, photography, and video coverage for all activities.',
      tasks_ar: JSON.stringify(['تغطية الفعاليات والندوات بالصور والفيديو', 'إنتاج فيديوهات توعوية قصيرة للسلامة الرقمية', 'تصميم الهوية البصرية والمطبوعات', 'توثيق أرشيف المبادرة الإعلامي']),
      sort_order: 6
    },
    {
      slug: 'marketing',
      name_ar: 'لجنة التسويق',
      name_en: 'Marketing Committee',
      description_ar: 'تدير الحملات الرقمية ومنصات التواصل الاجتماعي لنشر رسالة المبادرة والوصول لأكبر شريحة من الشباب.',
      description_en: 'Manages digital outreach campaigns and social media channels to amplify youth engagement.',
      tasks_ar: JSON.stringify(['إدارة صفحات Facebook وInstagram وTikTok', 'تخطيط حملات التوعية الرقمية', 'تحليل التفاعل والوصول الجماهيري', 'الترويج للبرامج التدريبية والفعاليات']),
      sort_order: 7
    },
    {
      slug: 'monitoring-evaluation',
      name_ar: 'لجنة المتابعة والتقييم',
      name_en: 'Monitoring & Evaluation Committee',
      description_ar: 'تراقب مؤشرات الأداء وجودة البرامج التدريبية وتقيس الأثر المجتمعي لجميع مشروعات المبادرة.',
      description_en: 'Tracks KPIs, program quality, and community impact across all initiative projects.',
      tasks_ar: JSON.stringify(['قياس أثر الندوات والدورات التدريبية', 'إعداد تقارير الأداء الدورية للجان', 'مراجعة استبيانات رضا المستفيدين', 'تقديم توصيات التحسين المستمر']),
      sort_order: 8
    },
    {
      slug: 'research-development',
      name_ar: 'لجنة البحث والتطوير',
      name_en: 'Research & Development Committee',
      description_ar: 'تدرس أحدث التهديدات السيبرانية وتقنيات الذكاء الاصطناعي وتبتكر حلولًا ومشروعات توعوية جديدة.',
      description_en: 'Researches emerging cyber threats and AI trends to design innovative awareness projects.',
      tasks_ar: JSON.stringify(['إعداد أوراق بحثية حول السلامة الرقمية', 'رصد ظواهر التنمر والابتزاز الإلكتروني', 'ابتكار مشروعات ومسابقات تكنولوجية جديدة', 'تحديث محتوى المكتبة الرقمية']),
      sort_order: 9
    }
  ];

  const insertCommittee = db.prepare(`
    INSERT INTO committees (slug, name_ar, name_en, logo_url, description_ar, description_en, tasks_ar, head_name, head_title, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const c of committees) {
    insertCommittee.run(
      c.slug,
      c.name_ar,
      c.name_en,
      OFFICIAL_SDG_LOGO,
      c.description_ar,
      c.description_en,
      c.tasks_ar,
      'يُحدَّث عبر لوحة الإدارة',
      'رئيس اللجنة',
      c.sort_order
    );
  }

  // Official Institutional Partners (Real entities only, NO fake companies!)
  const insertPartner = db.prepare(`
    INSERT INTO partners (name_ar, name_en, partner_type, description_ar, description_en, logo_url, website_url, show_in_marquee, marquee_order, is_visible)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertPartner.run(
    'مبادرة جيل رقمي آمن',
    'Safe Digital Generation Initiative',
    'umbrella',
    'المبادرة الشبابية التكنولوجية الرسمية لنشر الوعي بالأمن الرقمي وبناء القدرات التقنية للشباب.',
    'Official youth technology initiative for digital safety awareness and technical capacity building.',
    OFFICIAL_SDG_LOGO,
    '/',
    1,
    1,
    1
  );
  insertPartner.run(
    'الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن)',
    'Hikayat Watan Community Development Union',
    'umbrella',
    'المظلة الرسمية للمبادرة — المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي.',
    'Official umbrella federation — Registered No. 1279 of 2025 at the Ministry of Social Solidarity.',
    OFFICIAL_HEKAYET_LOGO,
    'https://hekayetwatan.net',
    1,
    2,
    1
  );
  insertPartner.run(
    'وزارة التضامن الاجتماعي (إشهار رقم 1279 لسنة 2025)',
    'Ministry of Social Solidarity (Reg. 1279/2025)',
    'government',
    'الجهة الرسمية المشرفة على إشهار الاتحاد النوعي حكاية وطن الحاضن لمبادرة جيل رقمي آمن.',
    'Official ministry overseeing registration No. 1279 of 2025.',
    OFFICIAL_MOSS_LOGO,
    'https://www.moss.gov.eg',
    1,
    3,
    1
  );

  // Default Electronic Card Design + 3 Flexible Official Logos (Initiative + Hakaya Watan + Ministry)
  const designResult = db
    .prepare(
      `INSERT INTO card_designs (name, card_type, front_bg, back_bg, accent_color, text_color, orientation, show_expiry, footer_note_ar, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      'التصميم الرسمي المعتمد — مبادرة جيل رقمي آمن',
      'standard',
      '#0A192F',
      '#0F172A',
      '#06B6D4',
      '#FFFFFF',
      'landscape',
      1,
      'تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) — المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي',
      1
    );

  const insertCardLogo = db.prepare(`
    INSERT INTO card_logos (name, logo_url, side, card_type, x_percent, y_percent, width_px, height_px, sort_order, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertCardLogo.run('شعار مبادرة جيل رقمي آمن', OFFICIAL_SDG_LOGO, 'both', 'all', 4, 7, 46, 46, 1, 1);
  insertCardLogo.run('شعار اتحاد حكاية وطن', OFFICIAL_HEKAYET_LOGO, 'front', 'all', 72, 7, 42, 42, 2, 1);
  insertCardLogo.run('شعار وزارة التضامن الاجتماعي', OFFICIAL_MOSS_LOGO, 'front', 'all', 85, 7, 42, 42, 3, 1);
  insertCardLogo.run('شعار اتحاد حكاية وطن (الخلف)', OFFICIAL_HEKAYET_LOGO, 'back', 'all', 72, 8, 40, 40, 4, 1);
  insertCardLogo.run('شعار وزارة التضامن الاجتماعي (الخلف)', OFFICIAL_MOSS_LOGO, 'back', 'all', 85, 8, 40, 40, 5, 1);

  // Official News (Launch announcement only)
  const insertNews = db.prepare(`
    INSERT INTO news (slug, title_ar, title_en, excerpt_ar, excerpt_en, content_ar, content_en, cover_image, author_name, category, keywords, committee_id, status, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertNews.run(
    'launch-safe-digital-generation-platform',
    'انطلاق المنصة الإلكترونية الرسمية لمبادرة جيل رقمي آمن تحت مظلة اتحاد حكاية وطن',
    'Official Launch of the Safe Digital Generation Platform under Hikayat Watan Union',
    'تدشين المنصة المؤسسية الرسمية لمبادرة جيل رقمي آمن لتعزيز الوعي السيبراني وتنمية المهارات الرقمية للشباب في مختلف المحافظات.',
    'Launching the official institutional platform for the Safe Digital Generation Initiative to empower youth in cybersecurity and digital skills.',
    'أعلنت مبادرة جيل رقمي آمن — SAFE DIGITAL GENERATION، العاملة تحت مظلة الاتحاد النوعي للجمعيات العاملة في مجال التنمية المجتمعية (حكاية وطن) المشهر برقم 1279 لسنة 2025 بوزارة التضامن الاجتماعي، عن إطلاق منصتها الإلكترونية الرسمية.\n\nتتيح المنصة للشباب والمتطوعين التقديم الإلكتروني للانضمام إلى لجان المبادرة التسع، والتسجيل في البرامج التدريبية المتخصصة في الأمن السيبراني والبرمجة والذكاء الاصطناعي، وإصدار كارنيهات العضوية الإلكترونية والشهادات المعتمدة المزودة برموز التحقق الرقمي QR Code.',
    'The Safe Digital Generation Initiative, operating under the Hikayat Watan Community Development Union (Reg. No. 1279/2025, Ministry of Social Solidarity), has officially launched its digital platform enabling youth volunteering, specialized tech training, and verified digital membership cards.',
    '/src/assets/images/hero_digital_safety_1795097420204.jpg',
    'المكتب الإعلامي للمبادرة',
    'بيانات رسمية',
    'مبادرة جيل رقمي آمن, حكاية وطن, الأمن الرقمي, تدريب الشباب',
    4,
    'published',
    '2026-11-10T10:00:00Z'
  );

  // Note: Trainings, events, projects, gallery, and digital library start clean for official Admin publishing.
  // Note: Leadership & Members start clean or with explicit institutional board placeholder entries only if updated by Admin.
  // Actually let's leave design_id reference ready.
  void designResult;
  ensureEnvAdmin();
}

export function ensureEnvAdmin() {
  const adminEmail = 'generationdigitalsafe@gmail.com';
  const envPass = process.env.INITIAL_ADMIN_PASSWORD;
  if (!envPass) return;

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail) as { id: number } | undefined;
  if (!existing) {
    const hash = bcrypt.hashSync(envPass, 12);
    const u = db
      .prepare('INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)')
      .run('المدير العام — مبادرة جيل رقمي آمن', adminEmail, hash, 'super_admin', 'active');
    db.prepare('INSERT INTO admins (user_id, role, permissions_json, title_ar) VALUES (?, ?, ?, ?)').run(
      u.lastInsertRowid,
      'super_admin',
      JSON.stringify(['*']),
      'المشرف العام للمبادرة'
    );
  }
}

export function generateSafeCode(prefix: string): string {
  const year = new Date().getFullYear();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${rand}`;
}

export function generateNextMemberNumber(): string {
  const row = db
    .prepare(
      `SELECT MAX(CAST(member_number AS INTEGER)) as max_num
       FROM members
       WHERE member_number GLOB '[0-9]*' AND member_number NOT GLOB '*[^0-9]*'`
    )
    .get() as { max_num: number | null } | undefined;

  let next = Math.max(0, Number(row?.max_num || 0)) + 1;
  while (true) {
    const formatted = next <= 999999 ? String(next).padStart(6, '0') : String(next);
    const exists = db.prepare('SELECT 1 FROM members WHERE member_number = ?').get(formatted);
    if (!exists) return formatted;
    next++;
  }
}

export function generateNextTrainerNumber(): string {
  const year = new Date().getFullYear();
  const rows = db
    .prepare('SELECT trainer_number FROM trainer_profiles')
    .all() as { trainer_number: string }[];
  let maxSeq = 0;
  for (const r of rows) {
    const m = String(r.trainer_number || '').match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  let next = maxSeq + 1;
  while (true) {
    const candidate = `TRN-${year}-${String(next).padStart(4, '0')}`;
    const exists = db.prepare('SELECT 1 FROM trainer_profiles WHERE trainer_number = ?').get(candidate);
    if (!exists) return candidate;
    next++;
  }
}

export function createVerifiedBackupSnapshot(label = 'snapshot'): {
  filename: string;
  path: string;
  sizeBytes: number;
  integrityOk: boolean;
  createdAt: string;
} {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
  const safeLabel = String(label || 'snapshot').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'snapshot';
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const filename = `sdg_initiative_${safeLabel}_${stamp}.db`;
  const targetPath = path.join(BACKUPS_DIR, filename);

  db.pragma('wal_checkpoint(TRUNCATE)');
  const escaped = targetPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);

  const checkDb = new Database(targetPath, { readonly: true });
  let integrityOk = false;
  try {
    const row = checkDb.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
    integrityOk = row?.integrity_check === 'ok';
  } finally {
    checkDb.close();
  }
  const st = fs.statSync(targetPath);
  return {
    filename,
    path: targetPath,
    sizeBytes: st.size,
    integrityOk,
    createdAt: new Date().toISOString()
  };
}

export function recordCardHistory(
  cardId: number | null,
  memberId: number,
  cardNumber: string,
  eventType: string,
  details: string,
  actorEmail = 'system'
): void {
  try {
    db.prepare(
      `INSERT INTO card_issuance_history (card_id, member_id, card_number, event_type, details, actor_email)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(cardId, memberId, cardNumber, eventType, details, actorEmail);
  } catch (err) {
    console.error('recordCardHistory error:', err);
  }
}

export function issueOrUpdateSingleCardForMember(params: {
  memberId: number;
  issuedBy?: string;
  designId?: number | null;
  expiryDate?: string;
  reissue?: boolean;
  archiveReason?: string;
}): { card: any; created: boolean } | null {
  const member = db.prepare('SELECT * FROM members WHERE id = ?').get(params.memberId) as any;
  if (!member) return null;

  const actor = params.issuedBy || 'admin';
  const existingCard = db
    .prepare("SELECT * FROM membership_cards WHERE member_id = ? AND status != 'archived' ORDER BY id DESC LIMIT 1")
    .get(member.id) as any;

  if (existingCard && !params.reissue && Number(existingCard.card_version || 1) >= 2) {
    return { card: existingCard, created: false };
  }

  const defaultDesign = db.prepare('SELECT id FROM card_designs ORDER BY is_default DESC, id ASC LIMIT 1').get() as { id: number } | undefined;
  const designId = params.designId || existingCard?.design_id || defaultDesign?.id || null;
  const isPresident = String(member.position_title || '').includes('رئيس المبادرة') && !String(member.position_title || '').includes('نائب');
  const exp =
    params.expiryDate !== undefined
      ? params.expiryDate
      : isPresident
        ? ''
        : member.expires_at || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const tx = db.transaction(() => {
    const activePriorCards = db
      .prepare("SELECT id, card_number FROM membership_cards WHERE member_id = ? AND status != 'archived'")
      .all(member.id) as { id: number; card_number: string }[];

    if (activePriorCards.length > 0) {
      const reason = params.archiveReason || 'إصدار النسخة الرسمية المعتمدة للكارنيه v2';
      db.prepare(
        `UPDATE membership_cards
         SET status = 'archived',
             archived_at = datetime('now'),
             archived_by = ?,
             archive_reason = COALESCE(NULLIF(archive_reason, ''), ?),
             updated_at = datetime('now')
         WHERE member_id = ? AND status != 'archived'`
      ).run(actor, reason, member.id);

      for (const oldCard of activePriorCards) {
        recordCardHistory(oldCard.id, member.id, oldCard.card_number, 'archived', reason, actor);
      }
    }

    const cardNumber = generateSafeCode('CARD');
    const qrToken = crypto.randomBytes(12).toString('hex');
    const info = db
      .prepare(
        `INSERT INTO membership_cards (
          member_id, card_number, design_id, issue_date, expiry_date, status, qr_token, issued_by,
          card_version, template_version, updated_at
        ) VALUES (?, ?, ?, date('now'), ?, 'active', ?, ?, 2, 'official_v2', datetime('now'))`
      )
      .run(member.id, cardNumber, designId, exp, qrToken, actor);
    const card = db.prepare('SELECT * FROM membership_cards WHERE id = ?').get(info.lastInsertRowid);
    recordCardHistory(
      Number(info.lastInsertRowid),
      member.id,
      cardNumber,
      activePriorCards.length > 0 ? 'reissued' : 'issued',
      activePriorCards.length > 0 ? 'إصدار الكارنيه الرسمي الجديد وأرشفة الكارنيه السابق' : 'إصدار كارنيه عضوية رسمي جديد',
      actor
    );
    return { card, created: true };
  });

  return tx();
}

export function saveMediaBlob(params: {
  publicUrl: string;
  folder: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
}): void {
  try {
    db.prepare(
      `INSERT INTO persistent_media_blobs (public_url, folder, filename, mime_type, size_bytes, data_blob)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(public_url) DO UPDATE SET
         mime_type = excluded.mime_type,
         size_bytes = excluded.size_bytes,
         data_blob = excluded.data_blob`
    ).run(params.publicUrl, params.folder, params.filename, params.mimeType, params.buffer.length, params.buffer);
  } catch (err) {
    console.error('saveMediaBlob notice:', err);
  }
}

