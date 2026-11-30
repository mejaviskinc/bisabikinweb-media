const WEBP_URL = /^https:\/\/[^\s]+\.webp(?:[?#][^\s]*)?$/i;
const HTTPS_URL = /^https:\/\/[^\s]+$/i;
const AI_LABEL = /^Ilustrasi AI\s*[—–-]\s*bukan dokumentasi peristiwa/i;
const DOCUMENTARY_LABEL = /(?:foto\s+dokumentasi|dokumentasi\s+peristiwa)/i;

/**
 * News image gate. Generic stock/context photos and vector graphics are not
 * documentary evidence. An AI visual is allowed only as the explicitly
 * labeled exception defined by MEDIA-IMAGE-POLICY.md.
 */
export function isCompliantNewsImage(article) {
  const image = String(article?.image || '').trim();
  const source = String(article?.image_source_url || '').trim();
  const alt = String(article?.image_alt || '').trim();
  const caption = String(article?.image_caption || '').trim();
  const credit = String(article?.image_credit || '').trim();
  const license = String(article?.image_license || '').trim();

  if (!WEBP_URL.test(image) || !HTTPS_URL.test(source) || !credit || !license) return false;

  const aiException =
    AI_LABEL.test(alt) &&
    AI_LABEL.test(caption) &&
    /ilustrasi\s+ai/i.test(credit) &&
    /(?:ai|kecerdasan buatan)/i.test(license) &&
    /(?:orisinal|original|dibuat internal)/i.test(license);

  if (aiException) return true;

  const documentaryPhoto =
    DOCUMENTARY_LABEL.test(alt) &&
    DOCUMENTARY_LABEL.test(caption) &&
    /(?:izin tertulis|lisensi editorial|editorial license|editorial use)/i.test(license);

  return documentaryPhoto;
}
