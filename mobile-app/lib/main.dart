import 'package:flutter/material.dart';
import 'services/noc_api.dart';
import 'screens/login_screen.dart';
import 'screens/home_shell.dart';
import 'widgets/noc_charts.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const AiIspOsNocApp());
}

class AiIspOsNocApp extends StatefulWidget {
  const AiIspOsNocApp({super.key});

  @override
  State<AiIspOsNocApp> createState() => _AiIspOsNocAppState();
}

class _AiIspOsNocAppState extends State<AiIspOsNocApp> {
  final NocApi _api = NocApi();
  bool _booting = true;
  bool _authenticated = false;

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    final session = await _api.restoreSession();
    if (!mounted) return;
    setState(() {
      _authenticated = session != null;
      _booting = false;
    });
  }

  Future<void> _logout() async {
    await _api.logout();
    if (!mounted) return;
    setState(() => _authenticated = false);
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'AI ISP OS NOC',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorSchemeSeed: NocPalette.primaryBlue,
        scaffoldBackgroundColor: NocPalette.canvasBg,
      ),
      home: _booting
          ? const Scaffold(body: Center(child: CircularProgressIndicator()))
          : _authenticated
              ? HomeShell(api: _api, onLogout: _logout)
              : LoginScreen(
                  api: _api,
                  onSuccess: () => setState(() => _authenticated = true),
                ),
    );
  }
}
