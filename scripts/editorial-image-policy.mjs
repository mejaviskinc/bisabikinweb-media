const HTTPS_URL = /^https:\/\/[^\s]+$/i;
const DOCUMENTARY_LABEL = /(?:foto\s+dokumentasi|dokumentasi\s+peristiwa)/i;
const ILLUSTRATION_LABEL = /ilustrasi/i;

// A licensed illustrative image is acceptable when its illustrative role is
// explicit. It must never be represented as a photograph of the event itself.
export function isCompliantNewsImage(article) {
  const image = String(article?.image || '').trim();
  const source = String(article?.image_source_url || '').trim();
  const alt = String(article?.image_alt || '').trim();
  const caption = String(article?.image_caption || '').trim();
  const credit = String(article?.image_credit || '').trim();
  const license = String(article?.image_license || '').trim();

  if (!HTTPS_URL.test(image) || !HTTPS_URL.test(source) || !credit || !license) return false;
  if (!alt || !caption) return false;

  const clearlyIllustrative = ILLUSTRATION_LABEL.test(alt) && ILLUSTRATION_LABEL.test(caption);
  const clearlyDocumentary =
    DOCUMENTARY_LABEL.test(alt) &&
    DOCUMENTARY_LABEL.test(caption) &&
    /(?:izin tertulis|lisensi editorial|editorial license|editorial use|public domain|cc0|cc by)/i.test(license);

  return clearlyIllustrative || clearlyDocumentary;
}
