import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { AuthLayout, ModeSwitch } from '../../components/layout/AuthLayout.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { useBrand } from '../../context/BrandContext.js';
import { useAuth } from '../../context/AuthContext.js';
import { Button, Input } from '../../components/ui/Button.js';

export const CustomerLogin: React.FC = () => {
  const [customerNumber, setCustomerNumber] = useState('');
  const { siteSlug } = useBrand();
  const [asked] = useState(() => new URLSearchParams(window.location.search).get('isp') || '');
  const slug = asked || siteSlug;
  const [authMode, setAuthMode] = useState<'otp' | 'password' | 'set_password'>('otp');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { login } = useAuth();
  const { lang } = useLanguage();
  const L = (en: string, te: string) => (lang === 'te' ? te : en);
  const navigate = useNavigate();

  const handleRequestOtp = async () => {
    if (!customerNumber.trim()) {
      setError('Please enter your Customer Number, email, or registered mobile number first.');
      return;
    }
    setError(null);
    setIsSendingOtp(true);
    setOtpMessage(null);

    try {
      if (slug.trim()) api.setTenantSlug(slug.trim());
      const res: any = await api.requestCustomerOtp(customerNumber.trim(), slug.trim() || undefined);
      if (res.success) {
        setOtpSent(true);
        setOtpMessage(res.message || '6-digit verification OTP dispatched to your registered mobile / WhatsApp.');
      } else {
        setError(res.error || 'Could not find subscriber account with this Customer Number.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to dispatch OTP. Please check your Customer Number.');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerNumber.trim()) {
      setError('Please enter your Customer Number or registered mobile.');
      return;
    }
    if ((authMode === 'otp' || authMode === 'set_password') && (!otp.trim() || otp.trim().length < 6)) {
      setError('Please request and enter the valid 6-digit verification OTP.');
      return;
    }
    if (authMode === 'password' && !password.trim()) {
      setError('Please enter your account password.');
      return;
    }
    if (authMode === 'set_password') {
      if (password.length < 8) {
        setError('New password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match. Please re-enter.');
        return;
      }
    }

    setIsLoading(true);
    setError(null);

    try {
      if (slug.trim()) api.setTenantSlug(slug.trim());
      const res: any = authMode === 'set_password'
        ? await api.customerSetPasswordWithOtp({
            customerNumber: customerNumber.trim(),
            otp: otp.trim(),
            newPassword: password,
            ...(slug.trim() ? { tenantSlug: slug.trim() } : {}),
          })
        : await api.customerLogin({
            customerNumber: customerNumber.trim(),
            otp: authMode === 'otp' ? otp.trim() : undefined,
            password: authMode === 'password' ? password : undefined,
            ...(slug.trim() ? { tenantSlug: slug.trim() } : {}),
          });

      if (res.success && res.token) {
        if (res.tenant?.slug) api.setTenantSlug(res.tenant.slug);
        login(res.token, res.user, res.tenant);
        navigate('/customer/home');
      } else {
        setError(res.error || 'Authentication failed. Please verify your credentials.');
      }
    } catch (err: any) {
      setError(err.message || 'Error communicating with ISP authentication server.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout portal="/customer/login" title={L('Customer sign in', 'కస్టమర్ లాగిన్')} error={error} notice={otpMessage}>
      {authMode !== 'set_password' && (
        <ModeSwitch
          value={authMode}
          onChange={(mode) => {
            setAuthMode(mode as 'otp' | 'password');
            setError(null);
          }}
          options={[
            { value: 'otp', label: L('One-time code', 'OTP కోడ్') },
            { value: 'password', label: L('Password', 'పాస్‌వర్డ్') },
          ]}
        />
      )}
      <form onSubmit={handleLogin} className="space-y-4">
        <Input
          label={L('Customer number or mobile', 'కస్టమర్ నంబర్ లేదా మొబైల్')}
          required
          autoComplete="username"
          value={customerNumber}
          onChange={(e) => setCustomerNumber(e.target.value)}
          helperText={L('The customer number is printed on your bill.', 'కస్టమర్ నంబర్ మీ బిల్లుపై ఉంటుంది.')}
        />
        {authMode !== 'password' && (
          <div className="flex items-end gap-2">
            <Input
              label={L('6-digit code', '6 అంకెల కోడ్')}
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, ''))}
            />
            <Button variant="secondary" type="button" onClick={handleRequestOtp} isLoading={isSendingOtp} className="whitespace-nowrap">
              {otpSent ? L('Resend', 'మళ్లీ పంపండి') : L('Send code', 'కోడ్ పంపండి')}
            </Button>
          </div>
        )}
        {authMode !== 'otp' && (
          <Input
            label={authMode === 'set_password' ? L('New password', 'కొత్త పాస్‌వర్డ్') : L('Password', 'పాస్‌వర్డ్')}
            type="password"
            required
            autoComplete={authMode === 'set_password' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            helperText={authMode === 'set_password' ? L('At least 8 characters.', 'కనీసం 8 అక్షరాలు.') : undefined}
          />
        )}
        {authMode === 'set_password' && (
          <Input
            label={L('Repeat new password', 'కొత్త పాస్‌వర్డ్ మళ్లీ ఇవ్వండి')}
            type="password"
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        )}
        <Button type="submit" className="w-full" isLoading={isLoading}>
          {authMode === 'set_password' ? L('Save password and sign in', 'పాస్‌వర్డ్ సేవ్ చేసి లాగిన్ అవ్వండి') : L('Sign in', 'లాగిన్')}
        </Button>
        {authMode !== 'otp' && (
          <button
            type="button"
            onClick={() => {
              setAuthMode(authMode === 'password' ? 'set_password' : 'password');
              setError(null);
            }}
            className="w-full text-center text-sm font-medium text-brand-600 hover:text-brand-700"
          >
            {authMode === 'password' ? L('Set or reset password', 'పాస్‌వర్డ్ సెట్ లేదా రీసెట్ చేయండి') : L('Back', 'వెనుకకు')}
          </button>
        )}
      </form>
    </AuthLayout>
  );
};
