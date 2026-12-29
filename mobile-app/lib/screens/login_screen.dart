import 'package:flutter/material.dart';
import '../services/noc_api.dart';
import '../widgets/noc_charts.dart';

class LoginScreen extends StatefulWidget {
  final NocApi api;
  final VoidCallback onSuccess;

  const LoginScreen({super.key, required this.api, required this.onSuccess});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _serverCtrl = TextEditingController(text: NocApi.defaultServerUrl);
  final _slugCtrl = TextEditingController(text: '');
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  final _newPassCtrl = TextEditingController();

  String _mode = 'password'; // 'password' | 'otp' | 'reset'
  String _otpStep = 'request'; // 'request' | 'tenantSelect' | 'verify'
  List<Map<String, dynamic>> _tenants = [];
  String? _destMasked;

  bool _showServer = NocApi.defaultServerUrl.isEmpty;
  bool _obscure = true;
  bool _loading = false;
  String? _error;
  String? _info;

  @override
  void dispose() {
    _serverCtrl.dispose();
    _slugCtrl.dispose();
    _emailCtrl.dispose();
    _passCtrl.dispose();
    _otpCtrl.dispose();
    _newPassCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitPassword() async {
    if (_emailCtrl.text.trim().isEmpty || _passCtrl.text.isEmpty) {
      setState(() => _error = 'Enter your email/phone and password.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
      _info = null;
    });
    final res = await widget.api.loginOperator(
      serverUrl: _serverCtrl.text,
      tenantSlug: _slugCtrl.text.isEmpty ? 'apex' : _slugCtrl.text,
      identifier: _emailCtrl.text,
      password: _passCtrl.text,
    );
    if (!mounted) return;
    setState(() => _loading = false);
    if (res['success'] == true) {
      widget.onSuccess();
    } else {
      setState(() => _error = (res['error'] ?? 'Login failed').toString());
    }
  }

  Future<void> _sendOtp({required bool forReset, String? overrideSlug}) async {
    if (_emailCtrl.text.trim().isEmpty) {
      setState(() => _error = 'Enter your registered mobile phone number or email.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
      _info = null;
    });
    final chosenSlug = overrideSlug ?? (_slugCtrl.text.trim().isEmpty ? null : _slugCtrl.text.trim());
    final res = forReset
        ? await widget.api.forgotOperatorPassword(
            serverUrl: _serverCtrl.text,
            identifier: _emailCtrl.text,
            tenantSlug: chosenSlug,
          )
        : await widget.api.requestOperatorOtp(
            serverUrl: _serverCtrl.text,
            identifier: _emailCtrl.text,
            tenantSlug: chosenSlug,
          );
    if (!mounted) return;
    setState(() => _loading = false);
    if (res['success'] == true) {
      if (res['requireTenantSelection'] == true && res['tenants'] is List) {
        setState(() {
          _tenants = List<Map<String, dynamic>>.from(res['tenants']);
          _otpStep = 'tenantSelect';
        });
      } else {
        if (res['tenantSlug'] != null) _slugCtrl.text = res['tenantSlug'].toString();
        setState(() {
          _destMasked = (res['destinationMasked'] ?? _emailCtrl.text).toString();
          _otpStep = 'verify';
          _info = (res['message'] ?? '6-digit OTP sent to operator WhatsApp / Email.').toString();
        });
      }
    } else {
      setState(() => _error = (res['error'] ?? 'Failed to dispatch OTP').toString());
    }
  }

  Future<void> _verifyOtpLogin() async {
    if (_otpCtrl.text.trim().isEmpty) {
      setState(() => _error = 'Enter the 6-digit OTP sent to your WhatsApp or Email.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await widget.api.verifyOperatorOtp(
      serverUrl: _serverCtrl.text,
      identifier: _emailCtrl.text,
      otp: _otpCtrl.text,
      tenantSlug: _slugCtrl.text.trim().isEmpty ? null : _slugCtrl.text.trim(),
    );
    if (!mounted) return;
    setState(() => _loading = false);
    if (res['success'] == true) {
      widget.onSuccess();
    } else {
      setState(() => _error = (res['error'] ?? 'Invalid or expired OTP').toString());
    }
  }

  Future<void> _verifyOtpPasswordReset() async {
    if (_otpCtrl.text.trim().isEmpty || _newPassCtrl.text.length < 8) {
      setState(() => _error = 'Enter the 6-digit OTP and a new password (min 8 chars).');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await widget.api.resetOperatorPassword(
      serverUrl: _serverCtrl.text,
      identifier: _emailCtrl.text,
      otp: _otpCtrl.text,
      newPassword: _newPassCtrl.text,
      tenantSlug: _slugCtrl.text.trim().isEmpty ? null : _slugCtrl.text.trim(),
    );
    if (!mounted) return;
    setState(() => _loading = false);
    if (res['success'] == true) {
      _passCtrl.text = _newPassCtrl.text;
      _otpCtrl.clear();
      _newPassCtrl.clear();
      setState(() {
        _mode = 'password';
        _otpStep = 'request';
        _info = (res['message'] ?? 'Password reset successfully! Sign in now.').toString();
      });
    } else {
      setState(() => _error = (res['error'] ?? 'Password reset failed').toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: NocPalette.canvasBg,
      body: SafeArea(
        child: SingleChildScrollView(
          child: Column(
            children: [
              Container(
                width: double.infinity,
                padding: const EdgeInsets.fromLTRB(24, 30, 24, 28),
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    colors: [Color(0xFF0B4EC9), Color(0xFF063280)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 44,
                          height: 44,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: const Icon(Icons.router_rounded, color: Colors.white, size: 26),
                        ),
                        const SizedBox(width: 12),
                        const Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('AI ISP OS', style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w800)),
                            Text('Smart Network • Smart Care', style: TextStyle(color: Color(0xFFBFDBFE), fontSize: 12, fontWeight: FontWeight.w500)),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    const Text('TEEVRA OLT & ONT NOC Mobile', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    const Text('Sign in with Password or WhatsApp / Email OTP', style: TextStyle(color: Color(0xFFDBEAFE), fontSize: 12)),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(16),
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: NocPalette.cardBorder),
                    boxShadow: const [BoxShadow(color: Color(0x140B4EC9), blurRadius: 16, offset: Offset(0, 6))],
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Mode Switcher: Password vs OTP Login
                      if (_mode != 'reset')
                        Container(
                          padding: const EdgeInsets.all(4),
                          decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(12)),
                          child: Row(
                            children: [
                              _modeTab('password', 'Password Login', Icons.lock_outline_rounded),
                              _modeTab('otp', 'OTP Login', Icons.sms_outlined),
                            ],
                          ),
                        )
                      else
                        Row(
                          children: [
                            const Expanded(
                              child: Text('Reset Operator Password via OTP', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800)),
                            ),
                            TextButton(
                              onPressed: () => setState(() {
                                _mode = 'password';
                                _otpStep = 'request';
                                _error = null;
                              }),
                              child: const Text('Back'),
                            ),
                          ],
                        ),
                      const SizedBox(height: 12),

                      if (_error != null) ...[
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFEF2F2),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: const Color(0xFFFECACA)),
                          ),
                          child: Text(_error!, style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12, fontWeight: FontWeight.w600)),
                        ),
                        const SizedBox(height: 10),
                      ],
                      if (_info != null) ...[
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: const Color(0xFFECFDF5),
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: const Color(0xFFA7F3D0)),
                          ),
                          child: Text(_info!, style: const TextStyle(color: Color(0xFF065F46), fontSize: 12, fontWeight: FontWeight.w600)),
                        ),
                        const SizedBox(height: 10),
                      ],

                      TextField(
                        controller: _emailCtrl,
                        keyboardType: TextInputType.emailAddress,
                        decoration: InputDecoration(
                          labelText: 'Mobile Number or Email',
                          prefixIcon: const Icon(Icons.person_outline_rounded, size: 20),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                          isDense: true,
                        ),
                      ),
                      const SizedBox(height: 10),

                      TextField(
                        controller: _slugCtrl,
                        decoration: InputDecoration(
                          labelText: 'ISP Tenant Slug (optional for OTP)',
                          hintText: 'e.g. apex or alpha',
                          prefixIcon: const Icon(Icons.apartment_rounded, size: 20),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                          isDense: true,
                        ),
                      ),
                      const SizedBox(height: 10),

                      if (_mode == 'password') ...[
                        TextField(
                          controller: _passCtrl,
                          obscureText: _obscure,
                          onSubmitted: (_) => _submitPassword(),
                          decoration: InputDecoration(
                            labelText: 'Password',
                            prefixIcon: const Icon(Icons.lock_outline_rounded, size: 20),
                            suffixIcon: IconButton(
                              icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined, size: 20),
                              onPressed: () => setState(() => _obscure = !_obscure),
                            ),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                            isDense: true,
                          ),
                        ),
                        const SizedBox(height: 12),
                        ElevatedButton(
                          onPressed: _loading ? null : _submitPassword,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: NocPalette.primaryBlue,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: _loading
                              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                              : const Text('Sign In to NOC', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                        ),
                        const SizedBox(height: 6),
                        TextButton(
                          onPressed: () => setState(() {
                            _mode = 'reset';
                            _otpStep = 'request';
                            _error = null;
                            _info = null;
                          }),
                          child: const Text(
                            'Forgot / Reset Password with OTP?',
                            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                          ),
                        ),
                      ] else ...[
                        if (_otpStep == 'tenantSelect') ...[
                          const Text('Select ISP Network:', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                          const SizedBox(height: 6),
                          ..._tenants.map(
                            (t) => Card(
                              child: ListTile(
                                dense: true,
                                title: Text((t['displayName'] ?? t['name'] ?? '').toString(), style: const TextStyle(fontWeight: FontWeight.w700)),
                                subtitle: Text('Slug: ${t['slug']}'),
                                trailing: const Icon(Icons.arrow_forward_rounded),
                                onTap: () {
                                  _slugCtrl.text = (t['slug'] ?? '').toString();
                                  _sendOtp(forReset: _mode == 'reset', overrideSlug: _slugCtrl.text);
                                },
                              ),
                            ),
                          ),
                        ] else if (_otpStep == 'verify') ...[
                          if (_destMasked != null)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Text('Code sent to $_destMasked', style: const TextStyle(fontSize: 11.5, color: Color(0xFF475569))),
                            ),
                          TextField(
                            controller: _otpCtrl,
                            keyboardType: TextInputType.number,
                            maxLength: 6,
                            decoration: InputDecoration(
                              labelText: '6-Digit OTP Code',
                              prefixIcon: const Icon(Icons.pin_outlined, size: 20),
                              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                              isDense: true,
                            ),
                          ),
                          if (_mode == 'reset') ...[
                            const SizedBox(height: 8),
                            TextField(
                              controller: _newPassCtrl,
                              obscureText: true,
                              decoration: InputDecoration(
                                labelText: 'New Password (Min 8 chars)',
                                prefixIcon: const Icon(Icons.lock_reset_rounded, size: 20),
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                                isDense: true,
                              ),
                            ),
                          ],
                          const SizedBox(height: 12),
                          ElevatedButton(
                            onPressed: _loading
                                ? null
                                : () => _mode == 'reset' ? _verifyOtpPasswordReset() : _verifyOtpLogin(),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: NocPalette.emerald,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(vertical: 14),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                            child: _loading
                                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                                : Text(
                                    _mode == 'reset' ? 'Verify OTP & Reset Password' : 'Verify OTP & Sign In',
                                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                                  ),
                          ),
                          TextButton(
                            onPressed: _loading ? null : () => _sendOtp(forReset: _mode == 'reset'),
                            child: const Text('Resend OTP', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                          ),
                        ] else ...[
                          ElevatedButton(
                            onPressed: _loading ? null : () => _sendOtp(forReset: _mode == 'reset'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: NocPalette.emerald,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(vertical: 14),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            ),
                            child: _loading
                                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                                : Text(
                                    _mode == 'reset' ? 'Send Password Reset OTP' : 'Send Login OTP (WhatsApp/Email)',
                                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                                  ),
                          ),
                        ],
                      ],

                      Align(
                        alignment: Alignment.centerRight,
                        child: TextButton(
                          onPressed: () => setState(() => _showServer = !_showServer),
                          child: Text(
                            _showServer ? 'Hide Server URL' : 'Server: ${_serverCtrl.text}',
                            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ),
                      if (_showServer)
                        TextField(
                          controller: _serverCtrl,
                          keyboardType: TextInputType.url,
                          decoration: InputDecoration(
                            labelText: 'ACS / NOC Server URL',
                            prefixIcon: const Icon(Icons.dns_outlined, size: 20),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                            isDense: true,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _modeTab(String id, String label, IconData icon) {
    final active = _mode == id;
    return Expanded(
      child: InkWell(
        onTap: () => setState(() {
          _mode = id;
          _otpStep = 'request';
          _error = null;
          _info = null;
        }),
        borderRadius: BorderRadius.circular(10),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 9),
          decoration: BoxDecoration(
            color: active ? Colors.white : Colors.transparent,
            borderRadius: BorderRadius.circular(10),
            boxShadow: active ? const [BoxShadow(color: Color(0x14000000), blurRadius: 4)] : null,
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 15, color: active ? NocPalette.primaryBlue : const Color(0xFF64748B)),
              const SizedBox(width: 5),
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: active ? NocPalette.primaryBlue : const Color(0xFF64748B),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
