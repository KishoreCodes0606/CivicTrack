import { zodResolver } from '@hookform/resolvers/zod';
import { emailSchema, loginSchema, registerSchema, resetPasswordSchema } from '@civictrack/shared';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { signIn, useAppDispatch, useDb } from '../../app/store';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Field';
import { home, roleName } from '../../lib/format';
import { landing, useAccount, useForgotPasswordMutation, useGetWardsQuery, useLoginMutation, useRegisterMutation, useResendVerificationMutation, useResetPasswordMutation, useVerifyEmailMutation } from '../account/api';
import { FormError, Frame } from '../account/Frame';
import { useAcceptInviteMutation } from '../manage/api';

const DemoEntry = () => {
  const db = useDb();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  return (
    <Card className="mt-6">
      <h2 className="mb-2 text-base">Demo mode</h2>
      <p className="mb-3 rounded-control bg-warn-50 p-3 text-sm text-warn-700">Try any role with invented data. Nothing here is sent to the server or linked to a real account.</p>
      <div className="grid grid-cols-2 gap-2">
        {(['citizen', 'staff', 'officer', 'admin'] as const).map((k) => {
          const demo = db.users.find((u) => u.email === `${k}@demo.test`)!;
          return (
            <Button key={k} variant="secondary" disabled={!demo.active} onClick={() => {
              dispatch(signIn(demo.id));
              navigate(from?.startsWith(home[demo.role]) ? from : home[demo.role]);
            }}>{roleName[demo.role]}</Button>
          );
        })}
      </div>
    </Card>
  );
};

export const Login = () => {
  const { user } = useAccount();
  const [login, { error, isLoading }] = useLoginMutation();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(loginSchema) });
  if (user) return <Navigate to={landing(user)} replace />;
  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <h1 className="mb-5">Log in</h1>
      <Card>
        <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => login(v))}>
          <FormError error={error} />
          <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
          <Input label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
          <Button type="submit" loading={isLoading}>Log in</Button>
        </form>
        <p className="mt-3 flex justify-between text-sm"><Link className="link" to="/forgot-password">Forgot password?</Link><Link className="link" to="/register">Create an account</Link></p>
      </Card>
      <DemoEntry />
    </div>
  );
};

const mismatch = { path: ['confirm'], message: 'The passwords do not match.' };
const signup = registerSchema.extend({ confirm: z.string() }).refine((v) => v.password === v.confirm, mismatch);

export const Register = () => {
  const { user } = useAccount();
  const wards = useGetWardsQuery();
  const [create, { error, isLoading }] = useRegisterMutation();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(signup) });
  if (user) return <Navigate to={landing(user)} replace />;
  return (
    <Frame title="Create a citizen account">
      <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit(({ confirm: _, ...v }) => create(v))}>
        <FormError error={error ?? wards.error} />
        <Input label="Full name" autoComplete="name" error={errors.fullName?.message} {...register('fullName')} />
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Input label="Phone" inputMode="numeric" autoComplete="tel" error={errors.phone?.message} {...register('phone')} />
        <Select key={wards.data?.length ?? 0} label="Ward" error={errors.areaId?.message} {...register('areaId')}>
          <option value="">Choose a ward</option>
          {wards.data?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
        <Input label="Password" type="password" autoComplete="new-password" hint="At least 8 characters." error={errors.password?.message} {...register('password')} />
        <Input label="Confirm password" type="password" autoComplete="new-password" error={errors.confirm?.message} {...register('confirm')} />
        <Button type="submit" loading={isLoading}>Create account</Button>
      </form>
      <p className="mt-3 text-sm">Already registered? <Link className="link" to="/login">Log in</Link></p>
    </Frame>
  );
};

export const ForgotPassword = () => {
  const [send, { error, isLoading, isSuccess, originalArgs }] = useForgotPasswordMutation();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(emailSchema) });
  return (
    <Frame title="Reset your password">
      {isSuccess ? <p>If an account uses <strong>{originalArgs?.email}</strong>, a reset link is on its way. It works for 30 minutes. <Link className="link" to="/login">Back to log in</Link></p> : (
        <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => send(v))}>
          <FormError error={error} />
          <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
          <Button type="submit" loading={isLoading}>Send reset link</Button>
        </form>
      )}
    </Frame>
  );
};

const newPassword = resetPasswordSchema.pick({ password: true }).extend({ confirm: z.string() }).refine((v) => v.password === v.confirm, mismatch);

export const ResetPassword = () => {
  const token = useSearchParams()[0].get('token');
  const [reset, { error, isLoading, isSuccess }] = useResetPasswordMutation();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(newPassword) });
  return (
    <Frame title="Choose a new password">
      {isSuccess ? <p>Your password is changed and other sessions are logged out. <Link className="link" to="/login">Log in</Link></p>
        : !token ? <p>This link is incomplete. <Link className="link" to="/forgot-password">Ask for a new one</Link></p> : (
          <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => reset({ token, password: v.password }))}>
            <FormError error={error} />
            <Input label="New password" type="password" autoComplete="new-password" error={errors.password?.message} {...register('password')} />
            <Input label="Confirm password" type="password" autoComplete="new-password" error={errors.confirm?.message} {...register('confirm')} />
            <Button type="submit" loading={isLoading}>Change password</Button>
            {error && <Link className="link text-sm" to="/forgot-password">Ask for a new link</Link>}
          </form>
        )}
    </Frame>
  );
};

/** A button, not an automatic call, so mail scanners that open links do not use them up. */
export const VerifyEmail = () => {
  const token = useSearchParams()[0].get('token');
  const [verify, check] = useVerifyEmailMutation();
  const [resend, resent] = useResendVerificationMutation();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(emailSchema) });
  return (
    <Frame title="Verify your email">
      {check.isSuccess ? <p>Your email is verified. <Link className="link" to="/account">Go to my account</Link></p> : (
        <div className="flex flex-col gap-4">
          <FormError error={check.error} />
          {token && !check.error && <Button loading={check.isLoading} onClick={() => verify({ token })}>Verify my email</Button>}
          {(!token || check.error) && (resent.isSuccess ? <p>If that account still needs verifying, a new link is on its way.</p> : (
            <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => resend(v))}>
              <FormError error={resent.error} />
              <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
              <Button type="submit" loading={resent.isLoading}>Send a new link</Button>
            </form>
          ))}
        </div>
      )}
    </Frame>
  );
};

export const AcceptInvite = () => {
  const token = useSearchParams()[0].get('token');
  const [accept, { error, isLoading, isSuccess }] = useAcceptInviteMutation();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(newPassword) });
  return (
    <Frame title="Set your password">
      {isSuccess ? <p>Your account is ready. <Link className="link" to="/login">Log in</Link></p>
        : !token ? <p>This link is incomplete. Ask your administrator for a new invite.</p> : (
          <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => accept({ token, password: v.password }))}>
            <FormError error={error} />
            <Input label="New password" type="password" autoComplete="new-password" hint="At least 8 characters." error={errors.password?.message} {...register('password')} />
            <Input label="Confirm password" type="password" autoComplete="new-password" error={errors.confirm?.message} {...register('confirm')} />
            <Button type="submit" loading={isLoading}>Set password</Button>
          </form>
        )}
    </Frame>
  );
};
