import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wrench, Phone, ArrowRight, Lock, Building2 } from 'lucide-react';
import { api } from '../../services/api.js';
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
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] flex items-center justify-center mx-auto text-[#B45309] shadow-lg shadow-amber-500/10 mb-4">
          <Wrench className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-[#0F172A]">Field Workforce Portal</h2>
        <p className="text-xs text-[#64748B] mt-1">Technician Dispatch & Optical Diagnostics App</p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white border border-[#E2E8F0] py-8 px-6 shadow-2xl rounded-2xl sm:px-10 backdrop-blur-md">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center space-x-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="mb-4 p-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs">
              {info}
            </div>
          )}

          <div className="mb-4 grid grid-cols-2 gap-2 rounded-lg bg-[#F1F5F9] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setAuthMode('password');
                setError(null);
              }}
              className={`rounded-md py-1.5 transition ${
                authMode === 'password' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              Password Login
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('otp');
                setError(null);
              }}
              className={`rounded-md py-1.5 transition ${
                authMode === 'otp' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              WhatsApp OTP
            </button>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <Input
              label="ISP Tenant Slug"
              required
              placeholder="Enter ISP tenant slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().trim())}
              icon={Building2}
            />

            <Input
              label="Registered Mobile Number"
              type="tel"
              required
              placeholder="Enter registered mobile number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              icon={Phone}
            />

            {authMode === 'password' ? (
              <Input
                label="Technician Password"
                type="password"
                required
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                icon={Lock}
              />
            ) : (
              <div className="space-y-2">
                <div className="flex items-end space-x-2">
                  <div className="flex-1">
                    <Input
                      label="6-Digit WhatsApp OTP"
                      type="text"
                      required
                      placeholder="Enter OTP code"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      icon={Lock}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleRequestOtp}
                    disabled={isLoading}
                    className="mb-0.5 whitespace-nowrap"
                  >
                    {otpSent ? 'Resend OTP' : 'Send OTP'}
                  </Button>
                </div>
              </div>
            )}

            <Button type="submit" className="w-full bg-amber-600 hover:bg-amber-500 text-white" isLoading={isLoading}>
              <span>Enter Field App</span>
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </form>

          <div className="mt-6 border-t border-[#E2E8F0] pt-4 flex items-center justify-between text-[11px] text-[#94A3B8]">
            <span>Role: Field Technician</span>
            <button
              type="button"
              onClick={() => navigate('/operator/login')}
              className="text-[#1677FF] hover:text-[#1D4ED8]"
            >
              Operator NOC →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
