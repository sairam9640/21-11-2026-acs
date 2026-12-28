import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { AuthLayout, ModeSwitch } from '../../components/layout/AuthLayout.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { useBrand } from '../../context/BrandContext.js';
import { useAuth } from '../../context/AuthContext.js';
import { Button, Input } from '../../components/ui/Button.js';

export const TechnicianLogin: React.FC = () => {
  const [phone, setPhone] = useState('');
  const [slug, setSlug] = useState('');
  const [authMode, setAuthMode] = useState<'password' | 'otp'>('password');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const { login } = useAuth();
  const { siteSlug } = useBrand();
  useEffect(() => {
    if (siteSlug) setSlug(siteSlug);
  }, [siteSlug]);
  const { lang } = useLanguage();
  const L = (en: string, te: string) => (lang === 'te' ? te : en);
  const navigate = useNavigate();

  const handleRequestOtp = async () => {
    if (!slug.trim() || !phone.trim()) {
      setError('Enter both ISP Tenant Slug and registered mobile number first.');
      return;
    }
    setIsLoading(true);
    setError(null);
    setInfo(null);
    api.setTenantSlug(slug);
    const res = await api.technicianRequestOtp(phone, slug);
    setIsLoading(false);
    if (res.success) {
      setOtpSent(true);
      setInfo(res.message || 'Verification OTP dispatched via WhatsApp.');
    } else {
      setError(res.error || 'Failed to send technician OTP.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setInfo(null);

    api.setTenantSlug(slug);
    const res =
      authMode === 'otp'
        ? await api.technicianLogin(phone, undefined, otp, slug)
        : await api.technicianLogin(phone, password, undefined, slug);
    setIsLoading(false);

    if (res.success && res.token) {
      login(res.token, res.user, res.tenant);
      navigate('/tech/jobs');
    } else {
      setError(res.error || 'Failed to authenticate technician session');
    }
  };

  return (
    <AuthLayout portal="/tech/login" title={L('Technician sign in', 'టెక్నీషియన్ లాగిన్')} error={error} notice={info}>
      <ModeSwitch
        value={authMode}
        onChange={(mode) => {
          setAuthMode(mode as 'password' | 'otp');
          setError(null);
        }}
        options={[
          { value: 'password', label: L('Password', 'పాస్‌వర్డ్') },
          { value: 'otp', label: L('WhatsApp code', 'WhatsApp కోడ్') },
        ]}
      />
      <form onSubmit={handleLogin} className="space-y-4">
        {!siteSlug && (
          <Input
            label={L('ISP code', 'ISP కోడ్')}
            required
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase().trim())}
            helperText={L('Your ISP admin can tell you this.', 'మీ ISP అడ్మిన్‌ను అడగండి.')}
          />
        )}
        <Input
          label={L('Mobile number', 'మొబైల్ నంబర్')}
          type="tel"
          required
          autoComplete="username"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        {authMode === 'password' ? (
          <Input
            label={L('Password', 'పాస్‌వర్డ్')}
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        ) : (
          <div className="flex items-end gap-2">
            <Input
              label={L('6-digit code', '6 అంకెల కోడ్')}
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.trim())}
            />
            <Button variant="secondary" type="button" onClick={handleRequestOtp} disabled={isLoading} className="whitespace-nowrap">
              {otpSent ? L('Resend', 'మళ్లీ పంపండి') : L('Send code', 'కోడ్ పంపండి')}
            </Button>
          </div>
        )}
        <Button type="submit" className="w-full" isLoading={isLoading}>{L('Sign in', 'లాగిన్')}</Button>
      </form>
    </AuthLayout>
  );
};
