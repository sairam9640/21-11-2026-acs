import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { api } from '../../services/api.js';
import { AuthLayout, ModeSwitch } from '../../components/layout/AuthLayout.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { useBrand } from '../../context/BrandContext.js';
import { useAuth } from '../../context/AuthContext.js';
import { Button, Input } from '../../components/ui/Button.js';

export const OperatorLogin: React.FC = () => {
  // Auth Policy State
  const [allowOtp, setAllowOtp] = useState(true);
  const [allowPassword, setAllowPassword] = useState(true);
  const [activeMode, setActiveMode] = useState<'otp' | 'password'>('otp');
  const [policyLoaded, setPolicyLoaded] = useState(false);

  // OTP Login State
  const [phone, setPhone] = useState('');
  const [slug, setSlug] = useState('');
  const [availableTenants, setAvailableTenants] = useState<any[]>([]);
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'phone' | 'tenantSelect' | 'otp'>('phone');
  const [destinationMasked, setDestinationMasked] = useState('');
  const [operatorName, setOperatorName] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [resendTimer, setResendTimer] = useState(30);

  // Password Login State
  const [passwordIdentifier, setPasswordIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [passwordSlug, setPasswordSlug] = useState('');

  // Reset Password via OTP State
  const [resetMode, setResetMode] = useState<'none' | 'request' | 'verify'>('none');
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetSlug, setResetSlug] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);

  // General State
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { login } = useAuth();
  const { siteSlug } = useBrand();
  // On its own web address the operator is known already
  useEffect(() => {
    if (!siteSlug) return;
    setSlug(siteSlug);
    setPasswordSlug(siteSlug);
  }, [siteSlug]);
  const { lang } = useLanguage();
  const L = (en: string, te: string) => (lang === 'te' ? te : en);
  const navigate = useNavigate();

  // Load Super Admin Auth Policy on mount
  useEffect(() => {
    const fetchPolicy = async () => {
      try {
        const res = await api.getOperatorAuthPolicy();
        if (res.success && res.policy) {
          const otpOk = res.policy.allowOtp !== false;
          const pwdOk = res.policy.allowPassword !== false;
          setAllowOtp(otpOk);
          setAllowPassword(pwdOk);

          if (!otpOk && pwdOk) {
            setActiveMode('password');
          } else if (otpOk && !pwdOk) {
            setActiveMode('otp');
          } else if (res.policy.primaryMethod === 'PASSWORD') {
            setActiveMode('password');
          } else {
            setActiveMode('otp');
          }
        }
      } catch (_) {
        // Default to both enabled
      } finally {
        setPolicyLoaded(true);
      }
    };

    fetchPolicy();
  }, []);

  const handleRequestOtp = async (e?: React.FormEvent, selectedSlug?: string) => {
    if (e) e.preventDefault();
    setIsLoading(true);
    setError(null);

    const targetSlug = selectedSlug || slug;
    const res = await api.operatorRequestOtp(phone, targetSlug || undefined);
    setIsLoading(false);

    if (res.success) {
      if (res.requireTenantSelection && res.tenants?.length > 1) {
        setAvailableTenants(res.tenants);
        setStep('tenantSelect');
      } else {
        setDestinationMasked(res.destinationMasked || phone);
        setOperatorName(res.operatorName || 'Operator');
        setTenantName(res.tenantName || 'Primary ISP');
        if (res.tenantSlug) setSlug(res.tenantSlug);
        setStep('otp');
        startResendCountdown();
      }
    } else {
      setError(res.error || 'Mobile number is not registered as an operator in the database.');
    }
  };

  const handleTenantSelect = (selectedSlug: string) => {
    setSlug(selectedSlug);
    handleRequestOtp(undefined, selectedSlug);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    const res = await api.operatorVerifyOtp(phone, otp, slug || undefined);
    setIsLoading(false);

    if (res.success && res.token) {
      login(res.token, res.user, res.tenant);
      navigate('/operator/dashboard');
    } else {
      setError(res.error || 'Invalid or expired WhatsApp OTP code.');
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    const res = await api.operatorLogin(passwordIdentifier, password, passwordSlug || undefined);
    setIsLoading(false);

    if (res.success && res.token) {
      login(res.token, res.user, res.tenant);
      navigate('/operator/dashboard');
    } else {
      setError(res.error || 'Invalid operator credentials. Please check your login details.');
    }
  };

  const handleRequestResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setResetSuccessMsg(null);
    const res = await api.operatorForgotPassword(resetIdentifier, resetSlug || undefined);
    setIsLoading(false);
    if (res.success) {
      if (res.tenantSlug) setResetSlug(res.tenantSlug);
      setResetMode('verify');
      setResetSuccessMsg(res.message || 'Reset OTP sent to your registered WhatsApp / Email.');
    } else {
      setError(res.error || 'Failed to dispatch reset OTP.');
    }
  };

  const handleVerifyResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    const res = await api.operatorResetPassword(resetIdentifier, resetOtp, resetNewPwd, resetSlug || undefined);
    setIsLoading(false);
    if (res.success) {
      setResetMode('none');
      setPasswordIdentifier(resetIdentifier);
      setPassword(resetNewPwd);
      setPasswordSlug(resetSlug);
      setResetOtp('');
      setResetNewPwd('');
      setResetSuccessMsg('పాస్‌వర్డ్ విజయవంతంగా రీసెట్ అయింది! ఇప్పుడు సైన్ ఇన్ చేయండి.');
    } else {
      setError(res.error || 'Invalid OTP or password reset failed.');
    }
  };

  const startResendCountdown = () => {
    setResendTimer(30);
    const interval = setInterval(() => {
      setResendTimer((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const identifierLabel = L('Mobile number or email', 'మొబైల్ నంబర్ లేదా ఈమెయిల్');
  const ispLabel = L('ISP code (optional)', 'ISP కోడ్ (అవసరమైతేనే)');
  const ispHelp = L('Only needed if you work with more than one ISP.', 'ఒకటి కంటే ఎక్కువ ISPలు ఉంటేనే ఇవ్వండి.');
  const back = L('Back', 'వెనుకకు');

  return (
    <AuthLayout
      portal="/login"
      title={L('Operator sign in', 'ఆపరేటర్ లాగిన్')}
      error={error}
      notice={resetSuccessMsg}
    >
      {policyLoaded && allowOtp && allowPassword && resetMode === 'none' && step === 'phone' && (
        <ModeSwitch
          value={activeMode}
          onChange={(mode) => {
            setActiveMode(mode as 'otp' | 'password');
            setError(null);
          }}
          options={[
            { value: 'otp', label: L('WhatsApp code', 'WhatsApp కోడ్') },
            { value: 'password', label: L('Password', 'పాస్‌వర్డ్') },
          ]}
        />
      )}

      {activeMode === 'otp' && allowOtp && step === 'phone' && (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <Input
            label={identifierLabel}
            required
            autoFocus
            autoComplete="username"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            helperText={L('We will send a 6-digit code to your WhatsApp.', 'మీ WhatsApp కు 6 అంకెల కోడ్ వస్తుంది.')}
          />
          <Button type="submit" className="w-full" isLoading={isLoading}>{L('Send code', 'కోడ్ పంపండి')}</Button>
        </form>
      )}

      {activeMode === 'otp' && step === 'tenantSelect' && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            {L('Your number is linked to more than one ISP. Choose one.', 'మీ నంబర్ ఒకటి కంటే ఎక్కువ ISPలకు లింక్ అయింది. ఒకటి ఎంచుకోండి.')}
          </p>
          {availableTenants.map((tenant) => (
            <button
              key={tenant.slug}
              type="button"
              onClick={() => handleTenantSelect(tenant.slug)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-4 py-3 text-left text-sm font-medium hover:border-brand-600"
            >
              {tenant.displayName}
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </button>
          ))}
          <Button variant="secondary" className="w-full" onClick={() => setStep('phone')}>{back}</Button>
        </div>
      )}

      {activeMode === 'otp' && step === 'otp' && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <p className="text-sm text-slate-600">
            {L('Enter the code sent to', 'ఈ నంబర్‌కు వచ్చిన కోడ్ ఇవ్వండి:')} <strong>{destinationMasked}</strong>
            {tenantName ? ` (${tenantName})` : ''}
          </p>
          <Input
            label={L('6-digit code', '6 అంకెల కోడ్')}
            required
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.trim())}
          />
          <Button type="submit" className="w-full" isLoading={isLoading}>{L('Sign in', 'లాగిన్')}</Button>
          <div className="flex justify-between text-sm">
            <button type="button" onClick={() => setStep('phone')} className="text-slate-500 hover:text-slate-900">
              {L('Change number', 'నంబర్ మార్చండి')}
            </button>
            <button
              type="button"
              onClick={() => handleRequestOtp()}
              disabled={resendTimer > 0 || isLoading}
              className="font-medium text-brand-600 hover:text-brand-700 disabled:text-slate-400"
            >
              {resendTimer > 0 ? L(`Resend in ${resendTimer}s`, `${resendTimer} సెకన్లలో మళ్లీ పంపవచ్చు`) : L('Resend code', 'మళ్లీ పంపండి')}
            </button>
          </div>
        </form>
      )}

      {activeMode === 'password' && allowPassword && resetMode === 'none' && (
        <form onSubmit={handlePasswordLogin} className="space-y-4">
          <Input
            label={identifierLabel}
            required
            autoFocus
            autoComplete="username"
            value={passwordIdentifier}
            onChange={(e) => setPasswordIdentifier(e.target.value)}
          />
          <Input
            label={L('Password', 'పాస్‌వర్డ్')}
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {!siteSlug && <Input label={ispLabel} value={passwordSlug} onChange={(e) => setPasswordSlug(e.target.value)} helperText={ispHelp} />}
          <Button type="submit" className="w-full" isLoading={isLoading}>{L('Sign in', 'లాగిన్')}</Button>
          <button
            type="button"
            onClick={() => {
              setResetIdentifier(passwordIdentifier);
              setResetSlug(passwordSlug);
              setResetMode('request');
              setError(null);
              setResetSuccessMsg(null);
            }}
            className="w-full text-center text-sm font-medium text-brand-600 hover:text-brand-700"
          >
            {L('Forgot password?', 'పాస్‌వర్డ్ మర్చిపోయారా?')}
          </button>
        </form>
      )}

      {activeMode === 'password' && resetMode !== 'none' && (
        <form onSubmit={resetMode === 'request' ? handleRequestResetOtp : handleVerifyResetPassword} className="space-y-4">
          <Input label={identifierLabel} required value={resetIdentifier} onChange={(e) => setResetIdentifier(e.target.value)} />
          {resetMode === 'verify' && (
            <>
              <Input
                label={L('6-digit code', '6 అంకెల కోడ్')}
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={resetOtp}
                onChange={(e) => setResetOtp(e.target.value.trim())}
              />
              <Input
                label={L('New password', 'కొత్త పాస్‌వర్డ్')}
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={resetNewPwd}
                onChange={(e) => setResetNewPwd(e.target.value)}
                helperText={L('At least 8 characters.', 'కనీసం 8 అక్షరాలు.')}
              />
            </>
          )}
          <Button type="submit" className="w-full" isLoading={isLoading}>
            {resetMode === 'request' ? L('Send code', 'కోడ్ పంపండి') : L('Change password', 'పాస్‌వర్డ్ మార్చండి')}
          </Button>
          <Button variant="secondary" className="w-full" onClick={() => setResetMode('none')}>{back}</Button>
        </form>
      )}
    </AuthLayout>
  );
};
