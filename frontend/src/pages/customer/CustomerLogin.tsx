import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wifi, Phone, ArrowRight, Lock, Building2, KeyRound, ShieldCheck, UserCheck, Eye, EyeOff } from 'lucide-react';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.js';
import { Button, Input } from '../../components/ui/Button.js';

export const CustomerLogin: React.FC = () => {
  const [customerNumber, setCustomerNumber] = useState('');
  const [slug, setSlug] = useState('');
  const [authMode, setAuthMode] = useState<'otp' | 'password' | 'set_password'>('otp');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { login } = useAuth();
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
      if (password.length < 6) {
        setError('New password must be at least 6 characters long.');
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
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400 shadow-xl shadow-emerald-500/10 mb-4">
          <Wifi className="w-9 h-9" />
        </div>
        <h2 className="text-2xl font-black tracking-tight text-white">Subscriber Self-Service Portal</h2>
        <p className="text-xs text-slate-400 mt-1">Manage Home Broadband, Live Wi-Fi & Instant Recharges</p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-slate-800 border border-slate-700/80 py-8 px-6 shadow-2xl rounded-2xl sm:px-10 backdrop-blur-md">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center space-x-2">
              <Lock className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {otpMessage && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{otpMessage}</span>
            </div>
          )}

          {/* Mode Tabs: OTP vs Password */}
          <div className="flex rounded-xl bg-slate-900/80 p-1 mb-6 border border-slate-700">
            <button
              type="button"
              onClick={() => { setAuthMode('otp'); setError(null); }}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
                authMode === 'otp'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Login with OTP</span>
            </button>
            <button
              type="button"
              onClick={() => { setAuthMode('password'); setError(null); }}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
                authMode === 'password' || authMode === 'set_password'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Login with Password</span>
            </button>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-300">
                Customer Number / Username
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  placeholder="e.g. CUST-RD-10023 or 9876543210"
                  value={customerNumber}
                  onChange={(e) => setCustomerNumber(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 text-white placeholder-slate-500 text-xs rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                />
                <UserCheck className="w-4 h-4 text-slate-500 absolute right-3 top-3" />
              </div>
              <p className="text-[10px] text-slate-400">
                Enter your Account # from your monthly bill or your registered phone number.
              </p>
            </div>

            {(authMode === 'otp' || authMode === 'set_password') && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-300">
                    6-Digit Verification OTP
                  </label>
                  <button
                    type="button"
                    onClick={handleRequestOtp}
                    disabled={isSendingOtp}
                    className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 hover:underline disabled:opacity-50"
                  >
                    {isSendingOtp ? 'Sending OTP...' : otpSent ? 'Resend OTP' : 'Send OTP Code'}
                  </button>
                </div>

                <div className="relative">
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="Enter 6-digit OTP"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full bg-slate-900 border border-slate-700 text-emerald-400 font-mono tracking-widest text-sm rounded-xl px-3.5 py-2.5 text-center focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 placeholder-slate-600"
                  />
                </div>

                {!otpSent && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleRequestOtp}
                    isLoading={isSendingOtp}
                    className="w-full border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 text-xs py-2"
                  >
                    <KeyRound className="w-3.5 h-3.5 mr-1.5" />
                    <span>Send Login OTP to Mobile / WhatsApp</span>
                  </Button>
                )}
              </div>
            )}

            {(authMode === 'password' || authMode === 'set_password') && (
              <div className="space-y-3 pt-1">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-300">
                      {authMode === 'set_password' ? 'New Account Password' : 'Account Password'}
                    </label>
                    {authMode === 'password' ? (
                      <button
                        type="button"
                        onClick={() => { setAuthMode('set_password'); setError(null); }}
                        className="text-[11px] font-bold text-emerald-400 hover:underline"
                      >
                        Set / Reset Password via OTP
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setAuthMode('password'); setError(null); }}
                        className="text-[11px] font-bold text-slate-400 hover:underline"
                      >
                        Back to Password Login
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder={authMode === 'set_password' ? 'Create password (min 6 chars)' : 'Enter account password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 text-white placeholder-slate-500 text-xs rounded-xl px-3.5 py-2.5 pr-10 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-slate-500 hover:text-slate-300"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {authMode === 'set_password' && (
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-300">
                      Confirm New Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="Re-enter new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 text-white placeholder-slate-500 text-xs rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                )}

                {authMode === 'password' && (
                  <p className="text-[10px] text-slate-400">
                    Need to set or reset your password? Click &ldquo;Set / Reset Password via OTP&rdquo; above.
                  </p>
                )}
              </div>
            )}

            <div className="pt-2">
              <Button
                type="submit"
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 text-xs shadow-lg shadow-emerald-600/20"
                isLoading={isLoading}
              >
                <span>
                  {authMode === 'otp'
                    ? 'Verify OTP & Enter Portal'
                    : authMode === 'set_password'
                    ? 'Set Password & Sign In'
                    : 'Sign In with Password'}
                </span>
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </form>

          <div className="mt-6 border-t border-slate-700/80 pt-4 flex items-center justify-between text-[11px] text-slate-400">
            <span>ISP Network Control</span>
            <button
              type="button"
              onClick={() => navigate('/operator/login')}
              className="text-sky-400 hover:text-sky-300 font-semibold"
            >
              Operator NOC →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
