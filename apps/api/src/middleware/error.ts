import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/AppError.js';

export const notFound: RequestHandler = () => {
  throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
};

const toAppError = (error: unknown): AppError => {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    const details = error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', details);
  }
  if (error instanceof MulterError) {
    return error.code === 'LIMIT_FILE_SIZE'
      ? new AppError(413, 'PAYLOAD_TOO_LARGE', 'A file is too large.')
      : new AppError(400, 'INVALID_FILE', 'Attach at most 5 photos and 2 PDF documents.');
  }
  const type = (error as { type?: string }).type;
  if (type === 'entity.parse.failed') return new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON.');
  if (type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  console.error(error);
  return new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on the server.');
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const { statusCode, code, message, details } = toAppError(error);
  res.status(statusCode).json({ success: false, error: { code, message, ...(details && { details }) } });
};
