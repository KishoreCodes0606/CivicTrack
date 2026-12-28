import { FILE_LIMITS } from '@civictrack/shared';
import { fileTypeFromBuffer } from 'file-type';
import multer from 'multer';
import sharp from 'sharp';
import type { FileStorage, StoredKind } from '../../services/storage.js';
import { AppError } from '../../utils/AppError.js';

export const receiveFiles = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: FILE_LIMITS.document.bytes, files: FILE_LIMITS.photo.count + FILE_LIMITS.document.count, fields: 12, fieldSize: 10_000 },
}).fields([
  { name: 'photos', maxCount: FILE_LIMITS.photo.count },
  { name: 'documents', maxCount: FILE_LIMITS.document.count },
]);

export type CheckedFile = { type: StoredKind; name: string; mimeType: string; content: Buffer };
type Uploaded = { photos?: Express.Multer.File[]; documents?: Express.Multer.File[] };

const refused = (message: string) => new AppError(400, 'INVALID_FILE', message);

const check = async (file: Express.Multer.File, kind: StoredKind): Promise<CheckedFile> => {
  const limit = FILE_LIMITS[kind];
  if (file.size > limit.bytes) throw new AppError(413, 'PAYLOAD_TOO_LARGE', `Each ${kind} must be at most ${limit.bytes / 1024 / 1024} MB.`);
  const mimeType = (await fileTypeFromBuffer(file.buffer))?.mime;
  if (!mimeType || !(limit.types as readonly string[]).includes(mimeType)) {
    throw refused(kind === 'photo' ? 'Photos must be JPEG, PNG or WebP images.' : 'Documents must be PDF files.');
  }
  // Re-encoding drops all metadata, including location. rotate() first applies the camera's orientation.
  const content = kind === 'photo'
    ? await sharp(file.buffer, { limitInputPixels: 50_000_000 }).rotate().toBuffer().catch(() => { throw refused('A photo could not be read.'); })
    : file.buffer;
  const name = file.originalname.replace(/[^\w.\- ]+/g, '_').slice(-80) || kind;
  return { type: kind, name, mimeType, content };
};

/** Every file is checked before any is stored. */
export const checkFiles = async (files: Uploaded = {}): Promise<CheckedFile[]> =>
  Promise.all([...(files.photos ?? []).map((f) => check(f, 'photo')), ...(files.documents ?? []).map((f) => check(f, 'document'))]);

export const discard = (storage: FileStorage, stored: { publicId: string; type: StoredKind }[]) =>
  Promise.all(stored.map((f) => storage.remove(f.publicId, f.type).catch((e: Error) => console.error(`File cleanup failed: ${e.message}`))));

export const storeFiles = async (storage: FileStorage, files: CheckedFile[]) => {
  const results = await Promise.allSettled(files.map(async ({ content, ...meta }) => ({ ...meta, size: content.length, publicId: await storage.save(content, meta.type) })));
  const saved = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (saved.length !== files.length) {
    await discard(storage, saved);
    throw new AppError(502, 'UPLOAD_FAILED', 'The files could not be saved. Please try again.');
  }
  return saved;
};
