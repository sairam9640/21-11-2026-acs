import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, KeyRound, Lock, Mail, Phone, User as UserIcon, UserPlus } from 'lucide-react';
import { api } from '../../services/api.js';
import { AuthLayout } from '../../components/layout/AuthLayout.js';
import { useAuth } from '../../context/AuthContext.js';
import { Button, Input } from '../../components/ui/Button.js';

/** One sign-in for the platform owner and for company admins; each goes to their own pages. */
export const SuperAdminLogin: React.FC<{ company?: boolean }> = ({ company = false }) => {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'email' | 'otp' | 'setup'>('email');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Initial Setup State
  const [setupData, setSetupData] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    // The installer opens this page on the server's own screen with the code already in the address
    setupToken: new URLSearchParams(window.location.hash.slice(1)).get('setup') || '',
  });

  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (company) return;
    // Check if any Super Admin exists in the database
    api.checkSuperAdminSetup().then((res) => {
      if (res && res.success && res.setupRequired) {
        setStep('setup');
      }
    }).catch(() => {
      // Keep default email step if status check fails
    });
  }, []);

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (setupData.password !== setupData.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (setupData.password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setIsLoading(true);
    setError(null);

    const res = await api.superAdminInitialSetup({
      fullName: setupData.fullName,
      email: setupData.email,
      phone: setupData.phone,
      password: setupData.password,
      setupToken: setupData.setupToken.trim() || undefined,
    });
    setIsLoading(false);

    if (res && res.success) {
      setSuccessMsg('Super Administrator created successfully! Please sign in.');
      setEmail(setupData.email);
      setStep('email');
    } else {
      setError(res?.error || 'Failed to initialize Super Administrator.');
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setSuccessMsg(null);

    const res = await api.superAdminRequestOtp(email);
    setIsLoading(false);

    if (res.success) {
      setStep('otp');
    } else {
      setError(res.error || 'Failed to send OTP');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    const res = await api.superAdminVerifyOtp(email, otp);
    setIsLoading(false);

    if (res.success && res.token) {
      login(res.token, res.user);
      navigate(res.user?.role === 'company_admin' ? '/company/dashboard' : '/superadmin/dashboard');
    } else {
      setError(res.error || 'Invalid OTP code or password.');
    }
  };

  return (
    <AuthLayout
      portal={company ? '/company/login' : '/superadmin/login'}
      title={step === 'setup' ? 'Create the first super admin' : company ? 'Company sign in' : 'Super admin sign in'}
      error={error}
      notice={successMsg}
    >
          {step === 'setup' ? (
            <form onSubmit={handleInitialSetup} className="space-y-4">
              <Input
                label="Full Name"
                type="text"
                required
                value={setupData.fullName}
                onChange={(e) => setSetupData({ ...setupData, fullName: e.target.value })}
                placeholder="e.g. Administrator"
                icon={UserIcon}
                autoFocus
              />

              <Input
                label="Super Admin Email"
                type="email"
                required
                value={setupData.email}
                onChange={(e) => setSetupData({ ...setupData, email: e.target.value })}
                placeholder="admin@yourisp.com"
                icon={Mail}
              />

              <Input
                label="Mobile Number (Optional)"
                type="tel"
                value={setupData.phone}
                onChange={(e) => setSetupData({ ...setupData, phone: e.target.value })}
                placeholder="+91 98765 43210"
                icon={Phone}
              />

              <Input
                label="Create Password (Min 8 characters)"
                type="password"
                required
                value={setupData.password}
                onChange={(e) => setSetupData({ ...setupData, password: e.target.value })}
                placeholder="••••••••"
                icon={KeyRound}
              />

              <Input
                label="Confirm Password"
                type="password"
                required
                value={setupData.confirmPassword}
                onChange={(e) => setSetupData({ ...setupData, confirmPassword: e.target.value })}
                placeholder="••••••••"
                icon={KeyRound}
              />

              <Input
                label="Setup token"
                type="password"
                value={setupData.setupToken}
                onChange={(e) => setSetupData({ ...setupData, setupToken: e.target.value })}
                helperText="The INITIAL_SETUP_TOKEN value from the server's .env file. Required on a live server."
                icon={Lock}
              />

              <Button type="submit" className="w-full" isLoading={isLoading}>
                <UserPlus className="w-4 h-4 mr-2" />
                <span>Create account</span>
              </Button>
            </form>
          ) : step === 'email' ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <Input
                label="Email or mobile number"
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter registered email or mobile number"
                icon={Mail}
                autoFocus
              />
              <p className="text-xs text-slate-400">
                We will send you a sign-in code. You can also use your password on the next step.
              </p>
              <Button type="submit" className="w-full" isLoading={isLoading}>
                <span>Continue</span>
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="p-3 bg-brand-50 border border-brand-200 rounded-lg text-xs text-brand-700 flex items-center justify-between">
                <span>Signing in as {email}</span>
                <button
                  type="button"
                  onClick={() => setStep('email')}
                  className="text-brand-600 underline hover:text-brand-700"
                >
                  Change
                </button>
              </div>

              <Input
                label="6-digit code or password"
                type="password"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder=""
                icon={KeyRound}
                autoFocus
              />

              <Button type="submit" className="w-full" isLoading={isLoading}>
                <CheckCircle2 className="w-4 h-4 mr-2" />
                <span>Sign in</span>
              </Button>
            </form>
          )}
    </AuthLayout>
  );
};
