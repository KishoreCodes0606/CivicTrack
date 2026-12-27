import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { mutate, signIn, useAppDispatch, useDb, useUser } from '../../app/store';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { home, roleName } from '../../lib/format';

const Frame = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="mx-auto max-w-md px-4 py-10">
    <h1 className="mb-2">{title}</h1>
    <p className="mb-5 rounded-control bg-warn-50 p-3 text-sm text-warn-700">Demo mode: everything stays in this browser. Passwords are not stored or checked, so do not type a real one.</p>
    <Card>{children}</Card>
  </div>
);

const email = z.email('Enter a valid email address.');
const password = z.string().min(8, 'Use at least 8 characters.');

export const Login = () => {
  const db = useDb();
  const user = useUser();
  const dispatch = useAppDispatch();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const { register, handleSubmit, setError, formState: { errors } } = useForm({ resolver: zodResolver(z.object({ email, password })) });
  if (user) return <Navigate to={from?.startsWith(home[user.role]) ? from : home[user.role]} replace />;

  const enter = (address: string) => {
    const match = db.users.find((u) => u.email === address.toLowerCase() && u.active);
    if (match) dispatch(signIn(match.id));
    else setError('email', { message: 'No active account uses this email.' });
  };
  return (
    <Frame title="Log in">
      <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => enter(v.email))}>
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Input label="Password" type="password" autoComplete="off" error={errors.password?.message} {...register('password')} />
        <Button type="submit">Log in</Button>
      </form>
      <p className="mt-3 flex justify-between text-sm"><Link className="link" to="/forgot-password">Forgot password?</Link><Link className="link" to="/register">Create an account</Link></p>
      <h2 className="mb-2 mt-6 text-base">Or enter as a demo user</h2>
      <div className="grid grid-cols-2 gap-2">
        {(['citizen', 'staff', 'officer', 'admin'] as const).map((k) => {
          const demo = db.users.find((u) => u.email === `${k}@demo.test`)!;
          return <Button key={k} variant="secondary" disabled={!demo.active} onClick={() => enter(demo.email)}>{roleName[demo.role]}</Button>;
        })}
      </div>
    </Frame>
  );
};

const signup = z.object({
  name: z.string().trim().min(2, 'Enter your full name.'), email, phone: z.string().regex(/^\d{10}$/, 'Enter a 10-digit phone number.'),
  areaId: z.string().min(1, 'Choose your ward.'), password, confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords do not match.' });

export const Register = () => {
  const db = useDb();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const { register, handleSubmit, setError, formState: { errors } } = useForm({ resolver: zodResolver(signup) });
  return (
    <Frame title="Create a citizen account">
      <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => {
        const address = v.email.toLowerCase();
        if (db.users.some((u) => u.email === address)) return setError('email', { message: 'This email already has an account.' });
        const id = `u-${Date.now().toString(36)}`;
        dispatch(mutate((d) => { d.users.push({ id, name: v.name, email: address, phone: v.phone, areaId: v.areaId, role: 'citizen', active: true, verified: false, createdAt: new Date().toISOString() }); }));
        dispatch(signIn(id));
        toast('Account created. Verify your email from your profile to report issues.');
        navigate('/citizen/profile');
      })}>
        <Input label="Full name" autoComplete="name" error={errors.name?.message} {...register('name')} />
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Input label="Phone" inputMode="numeric" autoComplete="tel" error={errors.phone?.message} {...register('phone')} />
        <Select label="Ward" error={errors.areaId?.message} {...register('areaId')}><option value="">Choose a ward</option>{db.areas.filter((a) => a.type === 'ward' && a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Input label="Password" type="password" autoComplete="off" error={errors.password?.message} {...register('password')} />
        <Input label="Confirm password" type="password" autoComplete="off" error={errors.confirm?.message} {...register('confirm')} />
        <Button type="submit">Create account</Button>
      </form>
      <p className="mt-3 text-sm">Already registered? <Link className="link" to="/login">Log in</Link></p>
    </Frame>
  );
};

export const ForgotPassword = () => {
  const [sent, setSent] = useState('');
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(z.object({ email })) });
  return (
    <Frame title="Reset your password">
      {sent ? <p>Demo mode sends no email. With the server connected, a reset link would go to <strong>{sent}</strong> if an account exists. <Link className="link" to="/login">Back to log in</Link></p> : (
        <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => setSent(v.email))}>
          <Input label="Email" type="email" error={errors.email?.message} {...register('email')} />
          <Button type="submit">Send reset link</Button>
        </form>
      )}
    </Frame>
  );
};
