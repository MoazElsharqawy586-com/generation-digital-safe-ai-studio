export interface CertificatePdfInput {
  certificate_number: string;
  recipient_name: string;
  course_title: string;
  issue_date: string;
  trainer_name?: string;
  template_style?: string;
  activity_type?: string;
  program_type?: string;
  hours_count?: number;
  days_count?: number;
  start_date?: string;
  end_date?: string;
  grade_ar?: string;
  title_ar?: string;
  subtitle_ar?: string;
  body_text_ar?: string;
  official_signer_name?: string;
  official_signer_title?: string;
  signature_url?: string;
  stamp_url?: string;
  certificate_image_url?: string;
  certificate_image_mime?: string;
  training_title_snapshot?: string;
  training_date_snapshot?: string;
  organizer_snapshot?: string;
  status?: string;
  pdf_url?: string;
}

/**
 * Downloads only an existing official certificate file (uploaded PDF/image or pre-generated PDF).
 * Programmatic certificate design generation has been removed per user request.
 */
export async function downloadCertificatePdf(cert: CertificatePdfInput, _qrDataUrl: string): Promise<void> {
  const targetUrl = String(cert.pdf_url || cert.certificate_image_url || '').trim();
  if (!targetUrl) {
    return;
  }

  const isPdf =
    Boolean(cert.pdf_url) ||
    String(cert.certificate_image_mime || '').toLowerCase().includes('pdf') ||
    /\.pdf(\?|$)/i.test(targetUrl);

  const ext = isPdf ? 'pdf' : 'png';
  const filename = `${cert.certificate_number || 'certificate'}.${ext}`;

  const res = await fetch(targetUrl);
  if (res.ok) {
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
  }
}
