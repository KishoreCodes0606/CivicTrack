import { isValidObjectId } from 'mongoose';
import { AppError } from '../../utils/AppError.js';

export const invalid = (field: string, message: string) => new AppError(400, 'VALIDATION_ERROR', message, [{ field, message }]);
export const conflict = (message: string) => new AppError(409, 'CONFLICT', message);
export const missing = () => new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');

export const assertId = (value: unknown): string => {
  if (!isValidObjectId(value)) throw missing();
  return String(value);
};

export const duplicate = (message: string) => (error: { code?: number }): never => {
  throw error.code === 11000 ? conflict(message) : error;
};
