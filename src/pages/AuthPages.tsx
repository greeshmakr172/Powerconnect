import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, ShieldAlert, ShieldCheck, Wrench, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { UserRole } from '../types/index.ts';

function roleHomePath(role: UserRole): string {
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'technician') return '/technician/dashboard';
  if (role === 'senior_authority') return '/senior/dashboard';
  return '/resident/dashboard';
}

function roleDisplayName(role: UserRole): string {
  if (role === 'admin') return 'Administrator';
  if (role === 'technician') return 'Technician';
  if (role === 'senior_authority') return 'Senior Authority';
  return 'Resident';
}

export const LoginPage: React.FC<{ portal?: UserRole }> = ({ portal }) => {
  const { login, logout, user: activeUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [adminExists, setAdminExists] = useState(true);

  const queryPortal = searchParams.get('portal');
  const targetPortal: UserRole | undefined =
    portal ||
    (queryPortal === 'technician' ||
    queryPortal === 'admin' ||
    queryPortal === 'resident' ||
    queryPortal === 'senior_authority'
      ? queryPortal
      : undefined);

  const hasMismatchParam = searchParams.get('mismatch') === '1';

  useEffect(() => {
    fetch('/api/auth/bootstrap-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setAdminExists(Boolean(d.adminExists));
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const signedInUser = await login(email, password);
      if (targetPortal && signedInUser.role !== targetPortal) {
        await logout();
        if (targetPortal === 'technician') {
          setError(
            `This account (${signedInUser.email}) is registered as a ${roleDisplayName(
              signedInUser.role
            )}, not a Technician. Technician accounts are provisioned by an Administrator under Admin → Technician Management.`
          );
        } else {
          setError(
            `This account (${signedInUser.email}) belongs to the ${roleDisplayName(
              signedInUser.role
            )} portal, not the ${roleDisplayName(targetPortal)} portal.`
          );
        }
        return;
      }
      navigate(roleHomePath(signedInUser.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const portalHeading =
    targetPortal === 'technician'
      ? 'Technician Field Portal'
      : targetPortal === 'admin'
        ? 'Administrator Operations Portal'
        : targetPortal === 'senior_authority'
          ? 'Senior Authority Escalation Portal'
          : targetPortal === 'resident'
            ? 'Resident Portal Sign In'
            : 'Portal Sign In';

  const portalSubheading =
    targetPortal === 'technician'
      ? 'Sign in with field crew credentials provisioned by your system administrator.'
      : targetPortal === 'admin'
        ? 'Sign in to manage outage verification, dispatch, and field technicians.'
        : targetPortal === 'senior_authority'
          ? 'Sign in to oversee 48-hour escalated complaints, priority dispatch, and resolution audits.'
          : targetPortal === 'resident'
            ? 'Sign in to report power outages and track repair completion.'
            : 'Sign in to access your Resident, Technician, Administrator, or Senior Authority portal.';

  const activeSessionMismatch = Boolean(
    activeUser && targetPortal && activeUser.role !== targetPortal
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 font-display font-bold text-slate-900">
            <Zap className="w-4 h-4 text-sky-600" />
            PowerConnect
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="flex items-start gap-3">
            {targetPortal === 'technician' && (
              <div className="w-10 h-10 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-800 shrink-0">
                <Wrench className="w-5 h-5" />
              </div>
            )}
            {targetPortal === 'admin' && (
              <div className="w-10 h-10 rounded-lg bg-slate-900 flex items-center justify-center text-white shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
            )}
            {targetPortal === 'senior_authority' && (
              <div className="w-10 h-10 rounded-lg bg-[#0B1D3A] flex items-center justify-center text-amber-400 shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
            )}
            <div>
              <h1 className="font-display font-bold text-2xl text-slate-900">{portalHeading}</h1>
              <p className="text-sm text-slate-600 mt-1">{portalSubheading}</p>
            </div>
          </div>

          {activeSessionMismatch && activeUser && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2.5">
              <div>
                {hasMismatchParam
                  ? `You cannot open the ${roleDisplayName(targetPortal!)} portal while signed in as a ${roleDisplayName(
                      activeUser.role
                    )} (${activeUser.email}).`
                  : `You are currently signed in as ${activeUser.fullName} (${roleDisplayName(
                      activeUser.role
                    )}).`}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => logout()}
                  className="px-3 py-1.5 font-semibold bg-zinc-900 text-white rounded-md hover:bg-zinc-800 cursor-pointer"
                >
                  Sign Out & Switch Account
                </button>
                <Link
                  to={roleHomePath(activeUser.role)}
                  className="px-3 py-1.5 font-semibold bg-white border border-amber-300 text-amber-900 rounded-md hover:bg-amber-100"
                >
                  Return to {roleDisplayName(activeUser.role)} Portal
                </Link>
              </div>
            </div>
          )}

          {!adminExists && targetPortal !== 'technician' && targetPortal !== 'senior_authority' && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span>No administrator exists yet.</span>
              <Link to="/admin-setup" className="font-semibold underline whitespace-nowrap">
                Setup Admin
              </Link>
            </div>
          )}

          {targetPortal === 'technician' && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
              Need technician credentials? Ask your administrator to provision a technician account under{' '}
              <span className="font-semibold text-slate-800">Admin → Staff & Technicians</span>.
            </div>
          )}

          {targetPortal === 'senior_authority' && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
              Senior Authority accounts are provisioned by the system administrator under{' '}
              <span className="font-semibold text-slate-800">Admin → Staff & Technicians → Senior Authorities</span>.
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={targetPortal === 'technician' ? 'tech@utility.local' : 'name@example.com'}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-slate-700">Password</label>
                <Link to="/reset-password" className="text-xs text-sky-700 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`w-full py-2.5 px-4 text-sm font-medium rounded-lg disabled:opacity-50 transition-colors cursor-pointer ${
                targetPortal === 'technician'
                  ? 'bg-amber-500 text-zinc-950 hover:bg-amber-600 font-semibold'
                  : targetPortal === 'admin'
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : targetPortal === 'senior_authority'
                      ? 'bg-[#0B1D3A] text-white hover:bg-slate-800'
                      : 'bg-sky-600 text-white hover:bg-sky-700'
              }`}
            >
              {loading
                ? 'Signing in...'
                : targetPortal === 'technician'
                  ? 'Sign In to Technician Portal'
                  : targetPortal === 'admin'
                    ? 'Sign In to Admin Portal'
                    : targetPortal === 'senior_authority'
                      ? 'Sign In to Senior Authority Portal'
                      : 'Sign In'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-600 space-y-2">
            {targetPortal !== 'technician' &&
              targetPortal !== 'admin' &&
              targetPortal !== 'senior_authority' && (
                <div className="text-sm">
                  New resident?{' '}
                  <Link to="/register" className="font-medium text-sky-700 hover:underline">
                    Register for an account
                  </Link>
                </div>
              )}
            <div className="flex flex-wrap items-center justify-center gap-3">
              {targetPortal !== 'resident' && (
                <Link to="/resident/login" className="text-sky-700 hover:underline font-medium">
                  Resident Portal
                </Link>
              )}
              {targetPortal !== 'technician' && (
                <Link to="/technician/login" className="text-amber-800 hover:underline font-medium">
                  Technician Portal
                </Link>
              )}
              {targetPortal !== 'admin' && (
                <Link to="/admin/login" className="text-slate-800 hover:underline font-medium">
                  Admin Portal
                </Link>
              )}
              {targetPortal !== 'senior_authority' && (
                <Link to="/senior/login" className="text-[#0B1D3A] hover:underline font-semibold">
                  Senior Authority
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    locality: '',
    address: '',
    meterNumber: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await register({
        email: form.email,
        password: form.password,
        fullName: form.fullName,
        phone: form.phone,
        address: form.address,
        locality: form.locality,
        meterNumber: form.meterNumber,
      });
      navigate('/resident/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8 flex flex-col justify-center">
      <div className="sm:mx-auto sm:w-full sm:max-w-lg space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 font-display font-bold text-slate-900">
            <Zap className="w-4 h-4 text-sky-600" />
            PowerConnect
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900">Resident Registration</h1>
            <p className="text-sm text-slate-600 mt-1">
              Create your resident account to report outages and track restoration progress.
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Locality / Ward</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Indiranagar"
                  value={form.locality}
                  onChange={(e) => setForm({ ...form, locality: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Meter / Consumer ID (Optional)</label>
                <input
                  type="text"
                  value={form.meterNumber}
                  onChange={(e) => setForm({ ...form, meterNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Street Address</label>
              <input
                type="text"
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Password (8+ chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Confirm Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-medium bg-sky-600 text-white rounded-lg hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loading ? 'Creating Account...' : 'Register as Resident'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 text-center text-sm text-slate-600">
            Already registered?{' '}
            <Link to="/login" className="font-medium text-sky-700 hover:underline">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ResetPasswordPage: React.FC = () => {
  const [step, setStep] = useState<'request' | 'confirm' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to request reset.');
      setMessage(data.message);
      if (data.verificationCode) {
        setIssuedCode(data.verificationCode);
      }
      setStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reset password.');
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md space-y-6">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Sign In</span>
        </Link>

        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-sky-600" />
            <h1 className="font-display font-bold text-xl text-slate-900">Reset Password</h1>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          {step === 'request' && (
            <form onSubmit={handleRequest} className="space-y-4">
              <p className="text-sm text-slate-600">
                Enter your registered account email to generate a time-limited reset verification code.
              </p>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-medium bg-sky-600 text-white rounded-lg hover:bg-sky-700 disabled:opacity-50"
              >
                {loading ? 'Generating Code...' : 'Request Reset Code'}
              </button>
            </form>
          )}

          {step === 'confirm' && (
            <form onSubmit={handleConfirm} className="space-y-4">
              {message && (
                <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900 space-y-1">
                  <div>{message}</div>
                  {issuedCode && (
                    <div className="font-mono font-bold text-sm pt-1">
                      Verification Code: {issuedCode}
                    </div>
                  )}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Verification Code</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Enter 8-character code"
                  className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">New Password (8+ chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-medium bg-sky-600 text-white rounded-lg hover:bg-sky-700 disabled:opacity-50"
              >
                {loading ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}

          {step === 'done' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
                Your password has been updated.
              </div>
              <Link
                to="/login"
                className="block w-full text-center py-2.5 px-4 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                Proceed to Sign In
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const AdminSetupPage: React.FC = () => {
  const { setupAdmin } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState<{ adminExists: boolean; passcodeConfigured: boolean } | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    passcode: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/auth/bootstrap-status')
      .then((r) => r.json())
      .then((d) => setStatus(d))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await setupAdmin(form);
      navigate('/admin/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md space-y-6">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </Link>

        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-slate-900" />
            <h1 className="font-display font-bold text-xl text-slate-900">
              Administrator Provisioning
            </h1>
          </div>

          {status?.adminExists && !status.passcodeConfigured ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-slate-100 border border-slate-200 text-sm text-slate-700">
                An initial administrator account is already provisioned. Public administrator registration is locked. Configure <code className="font-mono">ADMIN_PROVISION_PASSCODE</code> on the server to add additional administrators.
              </div>
              <Link
                to="/login"
                className="block w-full text-center py-2.5 px-4 text-sm font-medium bg-slate-900 text-white rounded-lg"
              >
                Sign In as Administrator
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-sm text-slate-600">
                {status?.passcodeConfigured
                  ? 'Enter the server provisioning passcode and administrator credentials.'
                  : 'Claim the initial administrator account for this PowerConnect deployment. This one-time setup locks automatically once claimed.'}
              </p>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Phone (Optional)</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Password (8+ chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {status?.passcodeConfigured && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Provisioning Passcode
                  </label>
                  <input
                    type="password"
                    required
                    value={form.passcode}
                    onChange={(e) => setForm({ ...form, passcode: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {loading ? 'Provisioning...' : 'Create Administrator Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
