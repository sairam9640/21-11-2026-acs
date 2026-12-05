import 'dart:async';
import 'package:flutter/material.dart';
import '../services/noc_api.dart';
import '../services/app_updater.dart';
import '../widgets/noc_charts.dart';
import 'tabs/home_dashboard_tab.dart';
import 'tabs/network_tab.dart';
import 'tabs/reports_profile_tabs.dart';
import 'broadband_detail_screen.dart';

class HomeShell extends StatefulWidget {
  final NocApi api;
  final VoidCallback onLogout;

  const HomeShell({super.key, required this.api, required this.onLogout});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tabIndex = 0;
  String _networkSubTab = 'olts';
  String? _ontStatusFilter;
  String? _ontSignalFilter;

  bool _loading = true;
  DateTime _lastUpdated = DateTime.now();
  Map<String, dynamic>? _dashData;
  Map<String, dynamic>? _featuredOnt;
  List<Map<String, dynamic>> _alerts = [];
  Map<String, dynamic>? _availableUpdate;
  final _searchCtrl = TextEditingController();
  Timer? _autoTimer;

  @override
  void initState() {
    super.initState();
    _loadDashboard();
    _checkOtaUpdate();
    _autoTimer = Timer.periodic(const Duration(seconds: 20), (_) {
      if (_tabIndex == 0 && mounted) _loadDashboard(silent: true);
    });
  }

  Future<void> _checkOtaUpdate() async {
    final upd = await AppUpdater.checkForUpdate(widget.api);
    if (mounted && upd != null) {
      setState(() => _availableUpdate = upd);
    }
  }

  @override
  void dispose() {
    _autoTimer?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadDashboard({bool silent = false}) async {
    if (!silent) setState(() => _loading = true);
    final results = await Future.wait([
      widget.api.getDashboard(),
      widget.api.getAlerts(acknowledged: false),
      widget.api.getOnts(q: _searchCtrl.text.trim(), limit: 8),
    ]);
    if (!mounted) return;
    final dRes = results[0];
    final aRes = results[1];
    final oRes = results[2];

    setState(() {
      if (dRes['success'] == true) _dashData = dRes;
      if (aRes['success'] == true) {
        _alerts = List<Map<String, dynamic>>.from(aRes['alerts'] ?? []);
      }
      if (oRes['success'] == true) {
        final list = List<Map<String, dynamic>>.from(oRes['onts'] ?? []);
        _featuredOnt = list.firstWhere(
          (x) => x['matchedCustomer'] == true,
          orElse: () => list.isNotEmpty ? list.first : <String, dynamic>{},
        );
        if (_featuredOnt != null && _featuredOnt!.isEmpty) _featuredOnt = null;
      }
      _lastUpdated = DateTime.now();
      _loading = false;
    });
  }

  void _navigateToTab(int idx, {String? networkSubTab, String? ontStatus, String? ontSignal}) {
    setState(() {
      _tabIndex = idx;
      if (networkSubTab != null) _networkSubTab = networkSubTab;
      _ontStatusFilter = ontStatus;
      _ontSignalFilter = ontSignal;
    });
  }

  @override
  Widget build(BuildContext context) {
    final alertCount = _alerts.length;
    final initials = widget.api.session?.initials ?? 'NOC';

    return Scaffold(
      backgroundColor: NocPalette.canvasBg,
      drawer: Drawer(
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            DrawerHeader(
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  colors: [Color(0xFF0B4EC9), Color(0xFF063280)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  const Text('AI ISP OS', style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w800)),
                  const Text('TEEVRA OLT & ONT NOC', style: TextStyle(color: Color(0xFFBFDBFE), fontSize: 12)),
                  const SizedBox(height: 8),
                  Text(
                    '${widget.api.session?.fullName ?? ''} (${widget.api.session?.tenantSlug ?? ''})',
                    style: const TextStyle(color: Colors.white70, fontSize: 11),
                  ),
                ],
              ),
            ),
            ListTile(
              leading: const Icon(Icons.home_rounded),
              title: const Text('NOC Dashboard'),
              onTap: () {
                Navigator.pop(context);
                _navigateToTab(0);
              },
            ),
            ListTile(
              leading: const Icon(Icons.manage_search_rounded, color: NocPalette.primaryBlue),
              title: const Text('Broadband Detail Lookup'),
              onTap: () {
                Navigator.pop(context);
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => BroadbandDetailScreen(api: widget.api, initialQuery: _searchCtrl.text.trim()),
                  ),
                );
              },
            ),
            ListTile(
              leading: const Icon(Icons.dns_rounded),
              title: const Text('OLT Management'),
              onTap: () {
                Navigator.pop(context);
                _navigateToTab(1, networkSubTab: 'olts');
              },
            ),
            ListTile(
              leading: const Icon(Icons.cell_tower_rounded),
              title: const Text('PON Monitoring'),
              onTap: () {
                Navigator.pop(context);
                _navigateToTab(1, networkSubTab: 'pons');
              },
            ),
            ListTile(
              leading: const Icon(Icons.router_rounded),
              title: const Text('ONT Monitoring'),
              onTap: () {
                Navigator.pop(context);
                _navigateToTab(1, networkSubTab: 'onts');
              },
            ),
            ListTile(
              leading: const Icon(Icons.table_chart_rounded),
              title: const Text('Reports & Excel (.xlsx)'),
              onTap: () {
                Navigator.pop(context);
                _navigateToTab(2);
              },
            ),
            ListTile(
              leading: const Icon(Icons.notifications_active_rounded),
              title: const Text('Alerts & Settings'),
              onTap: () {
                Navigator.pop(context);
                _navigateToTab(3);
              },
            ),
            const Divider(),
            ListTile(
              leading: const Icon(Icons.logout_rounded, color: NocPalette.red),
              title: const Text('Sign Out', style: TextStyle(color: NocPalette.red)),
              onTap: () {
                Navigator.pop(context);
                widget.onLogout();
              },
            ),
          ],
        ),
      ),
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(62),
        child: Container(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              colors: [Color(0xFF0A4EC8), Color(0xFF146AE6), Color(0xFF063280)],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            boxShadow: [BoxShadow(color: Color(0x22063280), blurRadius: 8, offset: Offset(0, 3))],
          ),
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6),
              child: Row(
                children: [
                  Builder(
                    builder: (ctx) => IconButton(
                      icon: const Icon(Icons.menu_rounded, color: Colors.white, size: 26),
                      onPressed: () => Scaffold.of(ctx).openDrawer(),
                    ),
                  ),
                  const Expanded(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'AI ISP OS',
                          style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800, height: 1.1),
                        ),
                        Text(
                          'Smart Network • Smart Care',
                          style: TextStyle(color: Color(0xFFDBEAFE), fontSize: 10.5, fontWeight: FontWeight.w500),
                        ),
                      ],
                    ),
                  ),
                  InkWell(
                    onTap: () => _navigateToTab(3),
                    borderRadius: BorderRadius.circular(20),
                    child: Padding(
                      padding: const EdgeInsets.all(6),
                      child: Stack(
                        clipBehavior: Clip.none,
                        children: [
                          const Icon(Icons.notifications_none_rounded, color: Colors.white, size: 25),
                          if (alertCount > 0)
                            Positioned(
                              right: -4,
                              top: -4,
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                                decoration: BoxDecoration(
                                  color: NocPalette.red,
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(color: Colors.white, width: 1.2),
                                ),
                                child: Text(
                                  alertCount > 99 ? '99+' : '$alertCount',
                                  style: const TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w800),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  InkWell(
                    onTap: () => _navigateToTab(3),
                    child: Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(
                        color: const Color(0xFF1D56B8),
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.white54, width: 1.4),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        initials,
                        style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                ],
              ),
            ),
          ),
        ),
      ),
      body: Column(
        children: [
          if (_availableUpdate != null)
            Container(
              width: double.infinity,
              color: const Color(0xFF065F46),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(
                children: [
                  const Icon(Icons.system_update_rounded, color: Colors.white, size: 18),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'App Update v${_availableUpdate!['versionName']} Available',
                      style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  ),
                  ElevatedButton(
                    onPressed: () => AppUpdater.downloadAndInstall(context, widget.api, _availableUpdate!),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.white,
                      foregroundColor: const Color(0xFF065F46),
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      minimumSize: const Size(0, 28),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                    child: const Text('Update Now', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
                  ),
                ],
              ),
            ),
          Expanded(
            child: IndexedStack(
              index: _tabIndex,
              children: [
                HomeDashboardTab(
                  api: widget.api,
                  dashData: _dashData,
                  featuredOnt: _featuredOnt,
                  alerts: _alerts,
                  searchCtrl: _searchCtrl,
                  lastUpdated: _lastUpdated,
                  loading: _loading,
                  onRefresh: () => _loadDashboard(),
                  onSearch: () {
                    final q = _searchCtrl.text.trim();
                    if (q.isNotEmpty) {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => BroadbandDetailScreen(api: widget.api, initialQuery: q),
                        ),
                      );
                    } else {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => BroadbandDetailScreen(api: widget.api),
                        ),
                      );
                    }
                  },
                  onNavigate: _navigateToTab,
                ),
                NetworkTab(
                  api: widget.api,
                  initialSubTab: _networkSubTab,
                  initialStatusFilter: _ontStatusFilter,
                  initialSignalFilter: _ontSignalFilter,
                ),
                ReportsTab(api: widget.api),
                ProfileTab(api: widget.api, onLogout: widget.onLogout),
              ],
            ),
          ),
        ],
      ),
      bottomNavigationBar: Container(
        color: NocPalette.darkNavyHeader,
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: 62,
            child: Row(
              children: [
                _bottomItem(0, 'Home', Icons.home_rounded),
                _bottomItem(1, 'Network', Icons.hub_rounded),
                _bottomItem(2, 'Reports', Icons.bar_chart_rounded),
                _bottomItem(3, 'Profile', Icons.person_rounded),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _bottomItem(int idx, String label, IconData icon) {
    final active = _tabIndex == idx;
    return Expanded(
      child: InkWell(
        onTap: () => setState(() => _tabIndex = idx),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 22, color: active ? NocPalette.cyanHighlight : Colors.white70),
            const SizedBox(height: 2),
            Text(
              label,
              style: TextStyle(
                fontSize: 11,
                fontWeight: active ? FontWeight.w800 : FontWeight.w600,
                color: active ? NocPalette.cyanHighlight : Colors.white70,
              ),
            ),
            const SizedBox(height: 3),
            AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              width: active ? 42 : 0,
              height: 2.5,
              decoration: BoxDecoration(
                color: NocPalette.cyanHighlight,
                borderRadius: BorderRadius.circular(4),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
