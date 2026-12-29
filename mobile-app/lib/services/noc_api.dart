import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Your server, given when the app is built: flutter build apk --dart-define=SERVER_URL=https://acs.example.net
const String defaultServer = String.fromEnvironment('SERVER_URL');

class NocUserSession {
  final String serverUrl;
  final String token;
  final String tenantSlug;
  final String fullName;
  final String email;
  final String role;

  NocUserSession({
    required this.serverUrl,
    required this.token,
    required this.tenantSlug,
    required this.fullName,
    required this.email,
    required this.role,
  });

  String get initials {
    final parts = fullName.trim().split(RegExp(r'\s+')).where((e) => e.isNotEmpty).toList();
    if (parts.isEmpty) return 'NOC';
    return parts.map((e) => e[0].toUpperCase()).take(2).join();
  }

  Map<String, dynamic> toJson() => {
        'serverUrl': serverUrl,
        'token': token,
        'tenantSlug': tenantSlug,
        'fullName': fullName,
        'email': email,
        'role': role,
      };

  factory NocUserSession.fromJson(Map<String, dynamic> json) => NocUserSession(
        serverUrl: (json['serverUrl'] ?? defaultServer).toString(),
        token: (json['token'] ?? '').toString(),
        tenantSlug: (json['tenantSlug'] ?? '').toString(),
        fullName: (json['fullName'] ?? 'NOC Operator').toString(),
        email: (json['email'] ?? '').toString(),
        role: (json['role'] ?? 'operator_admin').toString(),
      );
}

class NocApi {
  static const String defaultServerUrl = defaultServer;
  static const _kPrefKey = 'ai_isp_os_noc_session_v1';

  NocUserSession? session;

  Future<NocUserSession?> restoreSession() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kPrefKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      final parsed = NocUserSession.fromJson(jsonDecode(raw) as Map<String, dynamic>);
      if (parsed.token.isEmpty) return null;
      session = parsed;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  Future<void> saveSession(NocUserSession next) async {
    session = next;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kPrefKey, jsonEncode(next.toJson()));
  }

  Future<void> logout() async {
    session = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kPrefKey);
  }

  String get cleanBaseUrl => _cleanBase(session?.serverUrl ?? defaultServerUrl);

  String _cleanBase(String rawUrl) {
    var u = rawUrl.trim();
    if (!u.startsWith('http://') && !u.startsWith('https://')) {
      u = 'http://$u';
    }
    return u.replaceAll(RegExp(r'/+$'), '').replaceAll(RegExp(r'/api/v1$'), '');
  }

  Map<String, String> _headers() {
    final s = session;
    return {
      'Content-Type': 'application/json',
      if (s != null && s.token.isNotEmpty) 'Authorization': 'Bearer ${s.token}',
      if (s != null && s.tenantSlug.isNotEmpty) 'x-tenant-slug': s.tenantSlug,
    };
  }

  Future<Map<String, dynamic>> _persistAuthSuccess(
    String base,
    String fallbackSlug,
    String identifier,
    Map<String, dynamic> data,
  ) async {
    final userObj = (data['user'] as Map<String, dynamic>?) ?? {};
    final tenantObj = (data['tenant'] as Map<String, dynamic>?) ?? {};
    final next = NocUserSession(
      serverUrl: base,
      token: data['token'].toString(),
      tenantSlug: (tenantObj['slug'] ?? fallbackSlug).toString(),
      fullName: (userObj['fullName'] ?? userObj['name'] ?? identifier).toString(),
      email: (userObj['email'] ?? identifier).toString(),
      role: (userObj['role'] ?? 'operator_admin').toString(),
    );
    await saveSession(next);
    return {'success': true, 'session': next};
  }

  Future<Map<String, dynamic>> _authPost(String serverUrl, String path, Map<String, dynamic> body, [String? tenantSlug]) async {
    final base = _cleanBase(serverUrl);
    try {
      final resp = await http
          .post(
            Uri.parse('$base/api/v1/auth$path'),
            headers: {
              'Content-Type': 'application/json',
              if (tenantSlug != null && tenantSlug.trim().isNotEmpty) 'x-tenant-slug': tenantSlug.trim().toLowerCase(),
            },
            body: jsonEncode(body),
          )
          .timeout(const Duration(seconds: 15));
      final data = jsonDecode(resp.body) as Map<String, dynamic>;
      if (resp.statusCode >= 400 && data['success'] != false) {
        data['success'] = false;
        data['error'] ??= 'HTTP ${resp.statusCode}';
      }
      return data;
    } catch (e) {
      return {'success': false, 'error': 'Connection failed: $e'};
    }
  }

  Future<Map<String, dynamic>> loginOperator({
    required String serverUrl,
    required String tenantSlug,
    required String identifier,
    required String password,
  }) async {
    final base = _cleanBase(serverUrl);
    final slug = tenantSlug.trim().isEmpty ? 'apex' : tenantSlug.trim().toLowerCase();
    final data = await _authPost(
      serverUrl,
      '/operator/login',
      {'email': identifier.trim(), 'password': password, 'slug': slug},
      slug,
    );
    if (data['success'] == true && data['token'] != null) {
      return _persistAuthSuccess(base, slug, identifier, data);
    }
    return {'success': false, 'error': data['error'] ?? 'Invalid login credentials'};
  }

  Future<Map<String, dynamic>> requestOperatorOtp({
    required String serverUrl,
    required String identifier,
    String? tenantSlug,
  }) =>
      _authPost(serverUrl, '/operator/request-otp', {
        'phone': identifier.trim(),
        if (tenantSlug != null && tenantSlug.trim().isNotEmpty) 'slug': tenantSlug.trim().toLowerCase(),
      });

  Future<Map<String, dynamic>> verifyOperatorOtp({
    required String serverUrl,
    required String identifier,
    required String otp,
    String? tenantSlug,
  }) async {
    final base = _cleanBase(serverUrl);
    final slug = tenantSlug?.trim().isNotEmpty == true ? tenantSlug!.trim().toLowerCase() : 'default';
    final data = await _authPost(serverUrl, '/operator/verify-otp', {
      'phone': identifier.trim(),
      'otp': otp.trim(),
      if (tenantSlug != null && tenantSlug.trim().isNotEmpty) 'slug': tenantSlug.trim().toLowerCase(),
    });
    if (data['success'] == true && data['token'] != null) {
      return _persistAuthSuccess(base, slug, identifier, data);
    }
    return {'success': false, 'error': data['error'] ?? 'Invalid or expired OTP'};
  }

  Future<Map<String, dynamic>> forgotOperatorPassword({
    required String serverUrl,
    required String identifier,
    String? tenantSlug,
  }) =>
      _authPost(serverUrl, '/operator/forgot-password', {
        'phone': identifier.trim(),
        if (tenantSlug != null && tenantSlug.trim().isNotEmpty) 'slug': tenantSlug.trim().toLowerCase(),
      });

  Future<Map<String, dynamic>> resetOperatorPassword({
    required String serverUrl,
    required String identifier,
    required String otp,
    required String newPassword,
    String? tenantSlug,
  }) =>
      _authPost(serverUrl, '/operator/reset-password', {
        'phone': identifier.trim(),
        'otp': otp.trim(),
        'newPassword': newPassword,
        if (tenantSlug != null && tenantSlug.trim().isNotEmpty) 'slug': tenantSlug.trim().toLowerCase(),
      });

  Future<Map<String, dynamic>> _request(
    String method,
    String path, {
    Map<String, String>? query,
    Map<String, dynamic>? body,
  }) async {
    final s = session;
    if (s == null) return {'success': false, 'error': 'Not authenticated'};
    final base = _cleanBase(s.serverUrl);
    final uri = Uri.parse('$base/api/v1/noc$path').replace(
      queryParameters: query != null && query.isNotEmpty ? query : null,
    );
    try {
      late http.Response resp;
      if (method == 'GET') {
        resp = await http.get(uri, headers: _headers()).timeout(const Duration(seconds: 20));
      } else if (method == 'POST') {
        resp = await http
            .post(uri, headers: _headers(), body: body != null ? jsonEncode(body) : null)
            .timeout(const Duration(seconds: 25));
      } else if (method == 'PUT') {
        resp = await http
            .put(uri, headers: _headers(), body: body != null ? jsonEncode(body) : null)
            .timeout(const Duration(seconds: 20));
      } else if (method == 'DELETE') {
        resp = await http.delete(uri, headers: _headers()).timeout(const Duration(seconds: 20));
      } else {
        return {'success': false, 'error': 'Unsupported HTTP method'};
      }

      if (resp.body.isEmpty) {
        return {'success': resp.statusCode >= 200 && resp.statusCode < 300};
      }
      final decoded = jsonDecode(resp.body) as Map<String, dynamic>;
      if (resp.statusCode >= 400 && decoded['success'] != false) {
        decoded['success'] = false;
        decoded['error'] ??= 'HTTP ${resp.statusCode}';
      }
      return decoded;
    } catch (e) {
      return {'success': false, 'error': 'Network error: $e'};
    }
  }

  Future<Map<String, dynamic>> getDashboard([String? targetId]) => _request(
        'GET',
        '/dashboard',
        query: targetId != null && targetId.isNotEmpty ? {'targetId': targetId} : null,
      );

  Future<Map<String, dynamic>> broadbandLookup(String q) => _request(
        'GET',
        '/broadband-lookup',
        query: {'q': q.trim()},
      );

  Future<Map<String, dynamic>> getOlts() => _request('GET', '/olts');

  Future<Map<String, dynamic>> createOlt(Map<String, dynamic> payload) =>
      _request('POST', '/olts', body: payload);

  Future<Map<String, dynamic>> deleteOlt(String id) => _request('DELETE', '/olts/$id');

  Future<Map<String, dynamic>> testSnmp(String id) => _request('POST', '/olts/$id/test-snmp');

  Future<Map<String, dynamic>> testSsh(String id) => _request('POST', '/olts/$id/test-ssh');

  Future<Map<String, dynamic>> discoverOlt(String id) => _request('GET', '/olts/$id/discover');

  Future<Map<String, dynamic>> pollOlt(String id) => _request('POST', '/olts/$id/poll');

  Future<Map<String, dynamic>> toggleOlt(String id) => _request('POST', '/olts/$id/toggle');

  Future<Map<String, dynamic>> getPons([String? targetId]) => _request(
        'GET',
        '/pons',
        query: targetId != null && targetId.isNotEmpty ? {'targetId': targetId} : null,
      );

  Future<Map<String, dynamic>> getOnts({
    String? targetId,
    String? ponPort,
    String? status,
    String? signal,
    bool unmatchedOnly = false,
    String? q,
    int page = 1,
    int limit = 40,
  }) {
    final qs = <String, String>{
      'page': page.toString(),
      'limit': limit.toString(),
    };
    if (targetId != null && targetId.isNotEmpty) qs['targetId'] = targetId;
    if (ponPort != null && ponPort.isNotEmpty) qs['ponPort'] = ponPort;
    if (status != null && status.isNotEmpty) qs['status'] = status;
    if (signal != null && signal.isNotEmpty) qs['signal'] = signal;
    if (unmatchedOnly) qs['unmatchedOnly'] = 'true';
    if (q != null && q.isNotEmpty) qs['q'] = q;
    return _request('GET', '/onts', query: qs);
  }

  Future<Map<String, dynamic>> getOntDetail(
    String targetId,
    String ponPort,
    String onuIndex, {
    String range = '24h',
  }) =>
      _request(
        'GET',
        '/onts/${Uri.encodeComponent(targetId)}/${Uri.encodeComponent(ponPort)}/${Uri.encodeComponent(onuIndex)}',
        query: {'range': range},
      );

  Future<Map<String, dynamic>> getAlerts({bool? acknowledged, String? severity}) {
    final qs = <String, String>{};
    if (acknowledged != null) qs['acknowledged'] = acknowledged.toString();
    if (severity != null && severity.isNotEmpty) qs['severity'] = severity;
    return _request('GET', '/alerts', query: qs);
  }

  Future<Map<String, dynamic>> acknowledgeAlert(String alarmId) =>
      _request('POST', '/alerts/$alarmId/acknowledge');

  Future<Map<String, dynamic>> getHistory({String range = '24h', String? targetId}) {
    final qs = <String, String>{'range': range};
    if (targetId != null && targetId.isNotEmpty) qs['targetId'] = targetId;
    return _request('GET', '/history', query: qs);
  }

  Future<Map<String, dynamic>> getThresholds() => _request('GET', '/thresholds');

  Future<Map<String, dynamic>> saveThresholds(Map<String, dynamic> payload) =>
      _request('PUT', '/thresholds', body: payload);

  Future<Map<String, dynamic>> getVendors() => _request('GET', '/vendors');

  Future<Map<String, dynamic>> getScheduler() => _request('GET', '/scheduler');

  Future<Map<String, dynamic>> saveScheduler(Map<String, dynamic> payload) =>
      _request('PUT', '/scheduler', body: payload);

  Future<Map<String, dynamic>> getCollectionLogs() => _request('GET', '/collection-logs');

  Future<Map<String, dynamic>> downloadExcel({
    String reportType = 'complete',
    String? targetId,
    String? status,
  }) async {
    final s = session;
    if (s == null) return {'success': false, 'error': 'Not authenticated'};
    final base = _cleanBase(s.serverUrl);
    final qs = <String, String>{'reportType': reportType};
    if (targetId != null && targetId.isNotEmpty) qs['targetId'] = targetId;
    if (status != null && status.isNotEmpty) qs['status'] = status;
    final uri = Uri.parse('$base/api/v1/noc/export/excel').replace(queryParameters: qs);
    try {
      final resp = await http.get(uri, headers: _headers()).timeout(const Duration(seconds: 30));
      if (resp.statusCode != 200) {
        return {'success': false, 'error': 'Export failed (HTTP ${resp.statusCode})'};
      }
      final fname = 'NOC_${reportType}_${DateTime.now().millisecondsSinceEpoch}.xlsx';
      final extDir = Directory('/storage/emulated/0/Download');
      File file;
      try {
        final targetDir = await extDir.exists() ? extDir : Directory.systemTemp;
        file = File('${targetDir.path}/$fname');
        await file.writeAsBytes(resp.bodyBytes);
      } catch (_) {
        file = File('${Directory.systemTemp.path}/$fname');
        await file.writeAsBytes(resp.bodyBytes);
      }
      return {'success': true, 'path': file.path, 'bytes': resp.bodyBytes.length};
    } catch (e) {
      return {'success': false, 'error': 'Excel export error: $e'};
    }
  }

  Future<Map<String, dynamic>> getMobileVersion() async {
    final uri = Uri.parse('$cleanBaseUrl/api/v1/mobile/version');
    try {
      final resp = await http.get(uri, headers: {'Accept': 'application/json'}).timeout(const Duration(seconds: 10));
      return Map<String, dynamic>.from(jsonDecode(resp.body) as Map);
    } catch (e) {
      return {'success': false, 'error': 'Version check failed: $e'};
    }
  }
}
