export const REQUEST_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export const REQUEST_DOCUMENT_ALLOWED_MIME = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export const REQUEST_DOCUMENT_ALLOWED_EXT = new Set([
  '.pdf',
  '.doc',
  '.docx',
]);

export function isAllowedRequestDocument(file: Express.Multer.File): boolean {
  const name = file.originalname.toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  if (REQUEST_DOCUMENT_ALLOWED_EXT.has(ext)) return true;
  return REQUEST_DOCUMENT_ALLOWED_MIME.has(file.mimetype);
}
