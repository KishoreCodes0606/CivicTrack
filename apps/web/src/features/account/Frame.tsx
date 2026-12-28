import type { ReactNode } from 'react';
import { Card } from '../../components/ui/Card';
import { errorMessage } from './api';

export const Frame = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="mx-auto max-w-md px-4 py-10">
    <h1 className="mb-5">{title}</h1>
    <Card>{children}</Card>
  </div>
);

export const FormError = ({ error }: { error: unknown }) =>
  error ? <p role="alert" className="rounded-control bg-warn-50 p-3 text-sm text-warn-700">{errorMessage(error)}</p> : null;
