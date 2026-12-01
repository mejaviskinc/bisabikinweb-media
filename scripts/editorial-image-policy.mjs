const WEBP_URL = /^https:\/\/[^\s]+\.webp(?:[?#][^\s]*)?$/i;
const HTTPS_URL = /^https:\/\/[^\s]+$/i;
const AI_LABEL = /^Ilustrasi AI\s*[—–-]\s*bukan dokumentasi peristiwa/i;
const DOCUMENTARY_LABEL = /(?:foto\s+dokumentasi|dokumentasi\s+peristiwa)/i;

// Owner-approved exceptions must be added here by an explicit editorial code
// change. CMS metadata alone must never grant permission to use AI artwork as
// the lead visual for a news event.
const OWNER_APPROVED_AI_NEWS_IDS = new Set([]);

export function isCompliantNewsImage(article) {
  const image = String(article?.image || '').trim();
  const source = String(article?.image_source_url || '').trim();
  const alt = String(article?.image_alt || '').trim();
  const caption = String(article?.image_caption || '').trim();
  const credit = String(article?.image_credit || '').trim();
  const license = String(article?.image_license || '').trim();
  const articleId = String(article?.slug || article?.id || '').trim().toLowerCase();

  if (!WEBP_URL.test(image) || !HTTPS_URL.test(source) || !credit || !license) return false;

  const aiException =
    OWNER_APPROVED_AI_NEWS_IDS.has(articleId) &&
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
