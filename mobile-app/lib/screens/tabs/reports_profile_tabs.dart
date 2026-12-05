import 'package:flutter/material.dart';
import '../../services/noc_api.dart';
import '../../services/app_updater.dart';
import '../../widgets/noc_charts.dart';
import '../ont_detail_screen.dart';

class ReportsTab extends StatefulWidget {
  final NocApi api;
  const ReportsTab({super.key, required this.api});

  @override
  State<ReportsTab> createState() => _ReportsTabState();
}

class _ReportsTabState extends State<ReportsTab> {
  String _sub = 'excel';
  String _range = '24h';
  bool _loading = false;
  String? _busyExport;
  List<Map<String, dynamic>> _opticalOnts = [];
  List<Map<String, dynamic>> _histEvents = [];
  List<Map<String, dynamic>> _logs = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    if (_sub == 'optical') {
      final res = await widget.api.getOnts(limit: 60);
      if (mounted && res['success'] == true) {
        _opticalOnts = List<Map<String, dynamic>>.from(res['onts'] ?? []);
      }
    } else if (_sub == 'history') {
      final res = await widget.api.getHistory(range: _range);
      if (mounted && res['success'] == true) {
        _histEvents = List<Map<String, dynamic>>.from(res['events'] ?? []);
      }
    } else if (_sub == 'logs') {
      final res = await widget.api.getCollectionLogs();
      if (mounted && res['success'] == true) {
        _logs = List<Map<String, dynamic>>.from(res['logs'] ?? []);
      }
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _download(String reportType) async {
    setState(() => _busyExport = reportType);
    final res = await widget.api.downloadExcel(reportType: reportType);
    if (!mounted) return;
    setState(() => _busyExport = null);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          res['success'] == true ? 'Saved Excel: ${res['path']}' : (res['error'] ?? 'Export failed').toString(),
        ),
        backgroundColor: res['success'] == true ? NocPalette.emerald : NocPalette.red,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    const excelReports = [
      ('complete', 'Complete NOC Workbook (7 Sheets)', 'OLTs, PONs, All 22-Col ONTs, Optical, Offline, Critical & Events'),
      ('pon', 'PON-Wise Report', 'PON Summary + PON Averages & Min/Max RX'),
      ('ont', 'Complete ONT Inventory', 'All ONTs with customer mapping'),
      ('optical', 'Optical Power Report', 'ONT RX/TX, OLT RX/TX, Distance, Temp, Voltage'),
      ('offline', 'Offline ONTs Report', 'Offline, LOS & Dying Gasp ONTs'),
      ('low_rx', 'Low Optical Power ONTs', 'Warning & Critical RX breaches'),
      ('los', 'LOS Report', 'Loss of Signal fiber cuts'),
      ('dying_gasp', 'Dying Gasp Report', 'ONT power failure events'),
      ('historical', 'Historical Optical & Events', 'DB Optical time-series & transitions'),
      ('customer_mapping', 'Customer Mapping Audit', 'Matched subscribers & Unmatched queue'),
    ];

    return Column(
      children: [
        Container(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
          color: Colors.white,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _chip('excel', 'Excel (.xlsx)'),
                _chip('optical', 'Optical Power'),
                _chip('history', 'History'),
                _chip('logs', 'Collection Logs'),
              ],
            ),
          ),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _sub == 'excel'
                  ? ListView.builder(
                      padding: const EdgeInsets.all(12),
                      itemCount: excelReports.length,
                      itemBuilder: (_, i) {
                        final r = excelReports[i];
                        return Card(
                          margin: const EdgeInsets.only(bottom: 8),
                          child: ListTile(
                            leading: const Icon(Icons.table_view_rounded, color: NocPalette.emerald),
                            title: Text(r.$2, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
                            subtitle: Text(r.$3, style: const TextStyle(fontSize: 11)),
                            trailing: ElevatedButton(
                              onPressed: _busyExport == r.$1 ? null : () => _download(r.$1),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: NocPalette.primaryBlue,
                                foregroundColor: Colors.white,
                                padding: const EdgeInsets.symmetric(horizontal: 10),
                              ),
                              child: Text(_busyExport == r.$1 ? '...' : '.xlsx', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
                            ),
                          ),
                        );
                      },
                    )
                  : _sub == 'optical'
                      ? ListView.builder(
                          padding: const EdgeInsets.all(12),
                          itemCount: _opticalOnts.length,
                          itemBuilder: (_, i) {
                            final o = _opticalOnts[i];
                            return Card(
                              margin: const EdgeInsets.only(bottom: 8),
                              child: ListTile(
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => OntDetailScreen(
                                      api: widget.api,
                                      targetId: o['targetId'].toString(),
                                      ponPort: o['ponPort'].toString(),
                                      onuIndex: o['ontId'].toString(),
                                    ),
                                  ),
                                ),
                                title: Text(valOrUnavailable(o['customerName'] ?? o['ontName']), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
                                subtitle: Text('${o['oltName']} • ${o['ponPort']} #${o['ontId']}', style: const TextStyle(fontSize: 11)),
                                trailing: OpticalPowerChip(o['ontRxPowerDbm'], bucket: o['healthBucket']?.toString()),
                              ),
                            );
                          },
                        )
                      : _sub == 'history'
                          ? Column(
                              children: [
                                Padding(
                                  padding: const EdgeInsets.all(8),
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: ['1h', '6h', '24h', '7d', '30d'].map((r) {
                                      final active = _range == r;
                                      return Padding(
                                        padding: const EdgeInsets.symmetric(horizontal: 3),
                                        child: ChoiceChip(
                                          label: Text(r, style: const TextStyle(fontSize: 11)),
                                          selected: active,
                                          onSelected: (_) {
                                            setState(() => _range = r);
                                            _load();
                                          },
                                        ),
                                      );
                                    }).toList(),
                                  ),
                                ),
                                Expanded(
                                  child: _histEvents.isEmpty
                                      ? const Center(child: Text('No transitions in selected range.'))
                                      : ListView.builder(
                                          padding: const EdgeInsets.all(12),
                                          itemCount: _histEvents.length,
                                          itemBuilder: (_, i) {
                                            final ev = _histEvents[i];
                                            return Card(
                                              margin: const EdgeInsets.only(bottom: 6),
                                              child: ListTile(
                                                dense: true,
                                                  title: Text('${ev['eventType'] ?? 'EVENT'} • ${ev['ponPort'] ?? ''}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                                                  subtitle: Text('${ev['details'] ?? ev['message'] ?? ''}\n${fmtDateTime(ev['timestamp']?.toString())}', style: const TextStyle(fontSize: 11)),
                                              ),
                                            );
                                          },
                                        ),
                                ),
                              ],
                            )
                          : ListView.builder(
                              padding: const EdgeInsets.all(12),
                              itemCount: _logs.length,
                              itemBuilder: (_, i) {
                                final l = _logs[i];
                                return Card(
                                  margin: const EdgeInsets.only(bottom: 6),
                                  child: ListTile(
                                    dense: true,
                                    title: Text('${l['targetName']} (${l['method']} / ${l['status']})', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                                    subtitle: Text('Items: ${l['itemsCollected'] ?? 0} • ${l['durationMs'] ?? 0} ms • ${fmtDateTime(l['timestamp']?.toString())}', style: const TextStyle(fontSize: 11)),
                                  ),
                                );
                              },
                            ),
        ),
      ],
    );
  }

  Widget _chip(String id, String label) {
    final active = _sub == id;
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: ChoiceChip(
        label: Text(label, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
        selected: active,
        onSelected: (_) {
          setState(() => _sub = id);
          _load();
        },
      ),
    );
  }
}

class ProfileTab extends StatefulWidget {
  final NocApi api;
  final VoidCallback onLogout;
  const ProfileTab({super.key, required this.api, required this.onLogout});

  @override
  State<ProfileTab> createState() => _ProfileTabState();
}

class _ProfileTabState extends State<ProfileTab> {
  String _sub = 'alerts';
  bool _loading = true;
  String _versionLabel = 'v1.0.2 (Build 3)';
  List<Map<String, dynamic>> _alerts = [];
  List<Map<String, dynamic>> _vendors = [];
  Map<String, dynamic>? _scheduler;

  @override
  void initState() {
    super.initState();
    _load();
    _loadInstalledVersion();
  }

  Future<void> _loadInstalledVersion() async {
    final info = await AppUpdater.getInstalledVersion();
    if (mounted) {
      setState(() {
        _versionLabel = 'v${info['versionName']} (Build ${info['versionCode']})';
      });
    }
  }

  Future<void> _manualUpdateCheck() async {
    final upd = await AppUpdater.checkForUpdate(widget.api);
    if (!mounted) return;
    if (upd == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('You are on the latest version ($_versionLabel).')),
      );
      return;
    }
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Update v${upd['versionName']} Available', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        content: Text(
          (upd['releaseNotes']?.toString().isNotEmpty ?? false)
              ? upd['releaseNotes'].toString()
              : 'A newer version of AI ISP OS NOC is ready to install.',
          style: const TextStyle(fontSize: 13),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Later')),
          ElevatedButton(
            onPressed: () {
              Navigator.of(ctx).pop();
              AppUpdater.downloadAndInstall(context, widget.api, upd);
            },
            child: const Text('Update Now'),
          ),
        ],
      ),
    );
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    if (_sub == 'alerts') {
      final res = await widget.api.getAlerts(acknowledged: false);
      if (mounted && res['success'] == true) {
        _alerts = List<Map<String, dynamic>>.from(res['alerts'] ?? []);
      }
    } else if (_sub == 'vendors') {
      final res = await widget.api.getVendors();
      if (mounted && res['success'] == true) {
        _vendors = [
          ...List<Map<String, dynamic>>.from(res['builtin'] ?? []),
          ...List<Map<String, dynamic>>.from(res['custom'] ?? []),
        ];
      }
    } else if (_sub == 'scheduler') {
      final res = await widget.api.getScheduler();
      if (mounted && res['success'] == true) {
        _scheduler = res['scheduler'] as Map<String, dynamic>?;
      }
    }
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.api.session;
    return Column(
      children: [
        Container(
          width: double.infinity,
          margin: const EdgeInsets.all(12),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: NocPalette.cardBorder),
          ),
          child: Row(
            children: [
              CircleAvatar(
                radius: 22,
                backgroundColor: NocPalette.primaryBlue,
                child: Text(s?.initials ?? 'NOC', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(s?.fullName ?? 'NOC Operator', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800)),
                    Text(
                      '${s?.role ?? ''} • Tenant: ${s?.tenantSlug ?? ''}\n${s?.serverUrl ?? ''}\n$_versionLabel',
                      style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                    ),
                  ],
                ),
              ),
              IconButton(
                onPressed: widget.onLogout,
                icon: const Icon(Icons.logout_rounded, color: NocPalette.red),
                tooltip: 'Sign Out',
              ),
            ],
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(
            children: [
              _chip('alerts', 'Active Alerts'),
              _chip('vendors', 'Vendor Profiles'),
              _chip('scheduler', 'SNMP Scheduler'),
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ActionChip(
                  avatar: const Icon(Icons.lock_reset_rounded, size: 16, color: NocPalette.primaryBlue),
                  label: const Text('Reset Password (OTP)', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                  onPressed: _openOtpResetDialog,
                ),
              ),
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ActionChip(
                  avatar: const Icon(Icons.system_update_rounded, size: 16, color: NocPalette.emerald),
                  label: const Text('Check App Update', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                  onPressed: _manualUpdateCheck,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 6),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _sub == 'alerts'
                  ? _alerts.isEmpty
                      ? const Center(child: Text('No unacknowledged alarms.'))
                      : ListView.builder(
                          padding: const EdgeInsets.all(12),
                          itemCount: _alerts.length,
                          itemBuilder: (_, i) {
                            final a = _alerts[i];
                            return Card(
                              margin: const EdgeInsets.only(bottom: 8),
                              child: ListTile(
                                title: Text('${a['eventType']} • ${a['targetName']}', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800)),
                                subtitle: Text('${a['message'] ?? ''}\n${fmtDateTime(a['createdAt']?.toString())}', style: const TextStyle(fontSize: 11)),
                                trailing: ElevatedButton(
                                  onPressed: () async {
                                    await widget.api.acknowledgeAlert(a['_id'].toString());
                                    _load();
                                  },
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: NocPalette.primaryBlue,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(horizontal: 10),
                                  ),
                                  child: const Text('Ack', style: TextStyle(fontSize: 11)),
                                ),
                              ),
                            );
                          },
                        )
                  : _sub == 'vendors'
                      ? ListView.builder(
                          padding: const EdgeInsets.all(12),
                          itemCount: _vendors.length,
                          itemBuilder: (_, i) {
                            final v = _vendors[i];
                            return Card(
                              margin: const EdgeInsets.only(bottom: 8),
                              child: ListTile(
                                title: Text('${v['vendor']} — ${v['modelPattern']}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
                                subtitle: Text('${v['technology']} • OID ${v['enterpriseRootOid']}\n${v['notes'] ?? ''}', style: const TextStyle(fontSize: 11)),
                              ),
                            );
                          },
                        )
                      : ListView(
                          padding: const EdgeInsets.all(12),
                          children: [
                            NocSectionCard(
                              title: 'Active Background Polling Tiers',
                              icon: Icons.schedule_rounded,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('OLT Health Interval: ${_scheduler?['oltHealthIntervalSec'] ?? 30}s', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                                  const SizedBox(height: 4),
                                  Text('PON Summary Interval: ${_scheduler?['ponHealthIntervalSec'] ?? 60}s', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                                  const SizedBox(height: 4),
                                  Text('ONT Status Interval: ${_scheduler?['ontStatusIntervalSec'] ?? 120}s', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                                  const SizedBox(height: 4),
                                  Text('Optical History Interval: ${_scheduler?['opticalIntervalSec'] ?? 300}s', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                                  const SizedBox(height: 4),
                                  Text('Enabled: ${_scheduler?['enabled'] != false}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                                ],
                              ),
                            ),
                          ],
                        ),
        ),
      ],
    );
  }

  Future<void> _openOtpResetDialog() async {
    final s = widget.api.session;
    if (s == null) return;
    final otpCtrl = TextEditingController();
    final pwdCtrl = TextEditingController();
    String statusMsg = 'Tap "Send OTP" to receive a 6-digit reset OTP via WhatsApp/Email.';
    bool busy = false;
    await showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: const Text('Reset Password via OTP', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(statusMsg, style: const TextStyle(fontSize: 11.5, color: Color(0xFF475569))),
              const SizedBox(height: 10),
              TextField(
                controller: otpCtrl,
                keyboardType: TextInputType.number,
                maxLength: 6,
                decoration: const InputDecoration(labelText: '6-Digit OTP'),
              ),
              TextField(
                controller: pwdCtrl,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'New Password (min 8 chars)'),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: busy
                  ? null
                  : () async {
                      setD(() => busy = true);
                      final res = await widget.api.forgotOperatorPassword(
                        serverUrl: s.serverUrl,
                        identifier: s.email,
                        tenantSlug: s.tenantSlug,
                      );
                      setD(() {
                        busy = false;
                        statusMsg = (res['message'] ?? res['error'] ?? 'Done').toString();
                      });
                    },
              child: const Text('Send OTP'),
            ),
            ElevatedButton(
              onPressed: busy
                  ? null
                  : () async {
                      setD(() => busy = true);
                      final res = await widget.api.resetOperatorPassword(
                        serverUrl: s.serverUrl,
                        identifier: s.email,
                        otp: otpCtrl.text,
                        newPassword: pwdCtrl.text,
                        tenantSlug: s.tenantSlug,
                      );
                      setD(() => busy = false);
                      if (res['success'] == true && ctx.mounted) {
                        Navigator.pop(ctx);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Password updated!'), backgroundColor: NocPalette.emerald),
                          );
                        }
                      } else {
                        setD(() => statusMsg = (res['error'] ?? 'Reset failed').toString());
                      }
                    },
              child: const Text('Update Password'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _chip(String id, String label) {
    final active = _sub == id;
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: ChoiceChip(
        label: Text(label, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
        selected: active,
        onSelected: (_) {
          setState(() => _sub = id);
          _load();
        },
      ),
    );
  }
}
