import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordSchema, profileSchema, type AccountUser } from '@civictrack/shared';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router';
import { z } from 'zod';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Field';
import { Spinner } from '../../components/ui/Spinner';
import { roleName } from '../../lib/format';
import { useAccount, useChangePasswordMutation, useGetWardsQuery, useLogoutMutation, useResendVerificationMutation, useUpdateProfileMutation } from './api';
import { FormError } from './Frame';

const ProfileForm = ({ user }: { user: AccountUser }) => {
  const wards = useGetWardsQuery();
  const [save, { error, isLoading, isSuccess }] = useUpdateProfileMutation();
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user.fullName, phone: user.phone, areaId: user.areaId ?? undefined, emailUpdates: user.emailUpdates },
  });
  return (
    <Card>
      <form noValidate className="flex flex-col gap-3" onSubmit={handleSubmit((v) => save(v))}>
        <h2>Profile</h2>
        <FormError error={error} />
        <Input label="Full name" autoComplete="name" error={errors.fullName?.message} {...register('fullName')} />
        <Input label="Email" value={user.email} readOnly />
        <Input label="Phone" inputMode="numeric" autoComplete="tel" error={errors.phone?.message} {...register('phone')} />
        {user.role === 'citizen' && wards.data && (
          <Select label="Ward" error={errors.areaId?.message} {...register('areaId')}>
            {user.areaId && !wards.data.some((w) => w.id === user.areaId) && <option value={user.areaId}>Current ward (no longer offered)</option>}
            {wards.data.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        )}
        {(user.role === 'citizen' || user.role === 'field_staff') && (
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" {...register('emailUpdates')} />Email me updates</label>
        )}
        <Button type="submit" loading={isLoading}>Save profile</Button>
        {isSuccess && <p role="status" className="text-sm">Profile saved.</p>}
      </form>
    </Card>
  );
};

const passwords = changePasswordSchema.extend({ confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ['confirm'], message: 'The passwords do not match.' });

const PasswordForm = () => {
  const [change, { error, isLoading, isSuccess }] = useChangePasswordMutation();
  const { register, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(passwords) });
  return (
    <Card>
      <form noValidate className="flex flex-col gap-3" onSubmit={handleSubmit(async ({ confirm: _, ...v }) => {
        const result = await change(v);
        if (!result.error) reset();
      })}>
        <h2>Change password</h2>
        <FormError error={error} />
        <Input label="Current password" type="password" autoComplete="current-password" error={errors.currentPassword?.message} {...register('currentPassword')} />
        <Input label="New password" type="password" autoComplete="new-password" error={errors.newPassword?.message} {...register('newPassword')} />
        <Input label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirm?.message} {...register('confirm')} />
        <Button type="submit" loading={isLoading}>Change password</Button>
        {isSuccess && <p role="status" className="text-sm">Password changed. Other sessions are logged out.</p>}
      </form>
    </Card>
  );
};

export const AccountPage = () => {
  const { user, loading } = useAccount();
  const [logout, loggingOut] = useLogoutMutation();
  const [resend, resent] = useResendVerificationMutation();
  const navigate = useNavigate();
  if (loading) return <div className="grid place-items-center py-20"><Spinner /></div>;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="mb-2">My account</h1>
      <p className="mb-5 text-muted">{user.role === 'citizen' ? <Link className="link" to="/my">Go to my reports</Link>
        : user.role === 'super_admin' ? <Link className="link" to="/manage">Go to administration</Link>
          : user.role === 'dept_admin' ? <Link className="link" to="/office">Go to my department</Link>
          : <Link className="link" to="/tasks">Go to my tasks</Link>}</p>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ProfileForm user={user} />
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col items-start gap-3">
            <h2>Status</h2>
            <p className="text-sm">{roleName[user.role]}</p>
            <Badge tone={user.emailVerified ? 'success' : 'warn'}>{user.emailVerified ? 'Email verified' : 'Email not verified'}</Badge>
            {!user.emailVerified && <Button size="sm" loading={resent.isLoading} onClick={() => resend({ email: user.email })}>Send verification link again</Button>}
            {resent.isSuccess && <p role="status" className="text-sm">A new link is on its way.</p>}
            <FormError error={resent.error ?? loggingOut.error} />
            <Button variant="secondary" size="sm" loading={loggingOut.isLoading} onClick={async () => { const r = await logout(); if (!r.error) navigate('/'); }}>Log out</Button>
          </Card>
          <PasswordForm />
        </div>
      </div>
    </div>
  );
};
