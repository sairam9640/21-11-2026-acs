import 'package:flutter/material.dart';
import '../../services/noc_api.dart';
import '../../widgets/noc_charts.dart';
import '../ont_detail_screen.dart';

class NetworkTab extends StatefulWidget {
  final NocApi api;
  final String initialSubTab;
  final String? initialStatusFilter;
  final String? initialSignalFilter;

  const NetworkTab({
    super.key,
    required this.api,
    this.initialSubTab = 'olts',
    this.initialStatusFilter,
    this.initialSignalFilter,
  });

  @override
  State<NetworkTab> createState() => _NetworkTabState();
}

class _NetworkTabState extends State<NetworkTab> {
  late String _subTab;
  bool _loading = true;
  List<Map<String, dynamic>> _olts = [];
  List<Map<String, dynamic>> _pons = [];
  List<Map<String, dynamic>> _onts = [];

  String? _selectedTargetId;
  String? _selectedPonPort;
  String? _statusFilter;
  String? _signalFilter;
  final _searchCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _subTab = widget.initialSubTab;
    _statusFilter = widget.initialStatusFilter;
    _signalFilter = widget.initialSignalFilter;
    _load();
  }

  @override
  void didUpdateWidget(covariant NetworkTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialSubTab != oldWidget.initialSubTab ||
        widget.initialStatusFilter != oldWidget.initialStatusFilter ||
        widget.initialSignalFilter != oldWidget.initialSignalFilter) {
      _subTab = widget.initialSubTab;
      _statusFilter = widget.initialStatusFilter;
      _signalFilter = widget.initialSignalFilter;
      _load();
    }
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    if (_subTab == 'olts') {
      final res = await widget.api.getOlts();
      if (mounted && res['success'] == true) {
        _olts = List<Map<String, dynamic>>.from(res['olts'] ?? []);
      }
    } else if (_subTab == 'pons') {
      final res = await widget.api.getPons(_selectedTargetId);
      if (mounted && res['success'] == true) {
        _pons = List<Map<String, dynamic>>.from(res['pons'] ?? []);
      }
    } else {
      final res = await widget.api.getOnts(
        targetId: _selectedTargetId,
        ponPort: _selectedPonPort,
        status: _statusFilter,
        signal: _signalFilter,
        q: _searchCtrl.text.trim(),
        limit: 60,
      );
      if (mounted && res['success'] == true) {
        _onts = List<Map<String, dynamic>>.from(res['onts'] ?? []);
      }
    }
    if (mounted) setState(() => _loading = false);
  }

  void _snack(String msg, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: error ? NocPalette.red : NocPalette.emerald,
      ),
    );
  }

  Future<void> _runOltAction(String id, String action) async {
    Map<String, dynamic> res;
    if (action == 'snmp') {
      res = await widget.api.testSnmp(id);
    } else if (action == 'ssh') {
      res = await widget.api.testSsh(id);
    } else if (action == 'discover') {
      res = await widget.api.discoverOlt(id);
    } else {
      res = await widget.api.pollOlt(id);
    }
    if (res['success'] == true) {
      _snack(action == 'ssh' ? 'Read-Only SSH connected!' : 'OLT $action completed');
      _load();
    } else {
      _snack((res['error'] ?? 'Action failed').toString(), error: true);
    }
  }

  void _openAddOltDialog() {
    final nameCtrl = TextEditingController();
    final ipCtrl = TextEditingController();
    final commCtrl = TextEditingController(text: 'public');
    String vendor = 'VSOL';
    String oltType = 'EPON';
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: const Text('Add OLT Device', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'OLT Name')),
                TextField(controller: ipCtrl, decoration: const InputDecoration(labelText: 'OLT IP Address')),
                DropdownButtonFormField<String>(
                  initialValue: vendor,
                  decoration: const InputDecoration(labelText: 'Vendor'),
                  items: ['VSOL', 'HUAWEI', 'ZTE', 'FIBERHOME', 'CDATA', 'BDCOM', 'SYROTECH', 'GENERIC']
                      .map((v) => DropdownMenuItem(value: v, child: Text(v)))
                      .toList(),
                  onChanged: (v) => setD(() => vendor = v ?? 'VSOL'),
                ),
                DropdownButtonFormField<String>(
                  initialValue: oltType,
                  decoration: const InputDecoration(labelText: 'OLT Technology'),
                  items: ['EPON', 'GPON'].map((v) => DropdownMenuItem(value: v, child: Text(v))).toList(),
                  onChanged: (v) => setD(() => oltType = v ?? 'EPON'),
                ),
                TextField(controller: commCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Read-Only SNMP Community')),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                Navigator.pop(ctx);
                final res = await widget.api.createOlt({
                  'name': nameCtrl.text.trim(),
                  'ipAddress': ipCtrl.text.trim(),
                  'vendor': vendor,
                  'oltType': oltType,
                  'readOnlyCommunity': commCtrl.text.trim(),
                });
                if (res['success'] == true) {
                  _snack('OLT created cleanly');
                  _load();
                } else {
                  _snack((res['error'] ?? 'Create failed').toString(), error: true);
                }
              },
              child: const Text('Save OLT'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Container(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
          color: Colors.white,
          child: Row(
            children: [
              _segButton('olts', 'OLTs'),
              const SizedBox(width: 6),
              _segButton('pons', 'PON Ports'),
              const SizedBox(width: 6),
              _segButton('onts', 'ONTs'),
              const Spacer(),
              if (_subTab == 'olts')
                IconButton(
                  onPressed: _openAddOltDialog,
                  icon: const Icon(Icons.add_circle_rounded, color: NocPalette.primaryBlue),
                  tooltip: 'Add OLT',
                ),
              IconButton(
                onPressed: _load,
                icon: const Icon(Icons.refresh_rounded, color: NocPalette.primaryBlue),
              ),
            ],
          ),
        ),
        if (_subTab == 'onts')
          Container(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
            color: Colors.white,
            child: Column(
              children: [
                TextField(
                  controller: _searchCtrl,
                  onSubmitted: (_) => _load(),
                  decoration: InputDecoration(
                    hintText: 'Search SN / MAC / Customer / PPPoE...',
                    prefixIcon: const Icon(Icons.search_rounded, size: 18),
                    suffixIcon: IconButton(icon: const Icon(Icons.arrow_forward_rounded), onPressed: _load),
                    isDense: true,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                ),
                const SizedBox(height: 6),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      _filterChip('All', _statusFilter == null && _signalFilter == null, () {
                        setState(() {
                          _statusFilter = null;
                          _signalFilter = null;
                          _selectedPonPort = null;
                        });
                        _load();
                      }),
                      _filterChip('Online', _statusFilter == 'online', () {
                        setState(() => _statusFilter = 'online');
                        _load();
                      }),
                      _filterChip('Offline', _statusFilter == 'offline', () {
                        setState(() => _statusFilter = 'offline');
                        _load();
                      }),
                      _filterChip('LOS', _statusFilter == 'los', () {
                        setState(() => _statusFilter = 'los');
                        _load();
                      }),
                      _filterChip('Critical Optical', _signalFilter == 'critical', () {
                        setState(() => _signalFilter = 'critical');
                        _load();
                      }),
                    ],
                  ),
                ),
              ],
            ),
          ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: _load,
                  child: _subTab == 'olts'
                      ? _buildOltList()
                      : _subTab == 'pons'
                          ? _buildPonList()
                          : _buildOntList(),
                ),
        ),
      ],
    );
  }

  Widget _segButton(String id, String label) {
    final active = _subTab == id;
    return InkWell(
      onTap: () {
        setState(() => _subTab = id);
        _load();
      },
      borderRadius: BorderRadius.circular(20),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
        decoration: BoxDecoration(
          color: active ? NocPalette.primaryBlue : const Color(0xFFEFF6FF),
          borderRadius: BorderRadius.circular(20),
        ),
        child: Text(
          label,
          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: active ? Colors.white : NocPalette.primaryBlue),
        ),
      ),
    );
  }

  Widget _filterChip(String label, bool active, VoidCallback onTap) {
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: ChoiceChip(
        label: Text(label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
        selected: active,
        onSelected: (_) => onTap(),
      ),
    );
  }

  Widget _buildOltList() {
    if (_olts.isEmpty) {
      return ListView(
        children: const [
          Padding(padding: EdgeInsets.all(28), child: Center(child: Text('No OLTs configured yet. Tap + to add one.'))),
        ],
      );
    }
    return ListView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: _olts.length,
      itemBuilder: (_, i) {
        final o = _olts[i];
        final sys = (o['systemSummary'] as Map<String, dynamic>?) ?? {};
        return Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: NocSectionCard(
            title: '${o['name']} (${o['ipAddress']})',
            icon: Icons.dns_rounded,
            trailing: OntStatusChip((o['status'] ?? 'offline').toString()),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${o['vendor']} • ${o['oltType'] ?? 'EPON'} • SNMP ${o['snmpVersion']}:${o['snmpPort']} • ONTs: ${o['onlineOntsCount'] ?? 0}/${o['totalOntsCount'] ?? 0}',
                  style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 4),
                Text(
                  'CPU: ${valOrUnavailable(sys['cpuPercent'], '%')} • Mem: ${valOrUnavailable(sys['memoryPercent'], '%')} • Temp: ${valOrUnavailable(sys['temperatureC'], '°C')}',
                  style: const TextStyle(fontSize: 11, color: Color(0xFF475569)),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    _miniBtn('Test SNMP', () => _runOltAction(o['_id'].toString(), 'snmp')),
                    _miniBtn('Test SSH', () => _runOltAction(o['_id'].toString(), 'ssh')),
                    _miniBtn('Poll Now', () => _runOltAction(o['_id'].toString(), 'poll')),
                    _miniBtn('View PONs', () {
                      setState(() {
                        _selectedTargetId = o['_id'].toString();
                        _subTab = 'pons';
                      });
                      _load();
                    }),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _miniBtn(String label, VoidCallback onTap) {
    return OutlinedButton(
      onPressed: onTap,
      style: OutlinedButton.styleFrom(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        minimumSize: Size.zero,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      ),
      child: Text(label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
    );
  }

  Widget _buildPonList() {
    if (_pons.isEmpty) {
      return ListView(children: const [Padding(padding: EdgeInsets.all(28), child: Center(child: Text('No discovered PON ports yet.')))]);
    }
    return ListView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: _pons.length,
      itemBuilder: (_, i) {
        final p = _pons[i];
        return Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: ListTile(
            onTap: () {
              setState(() {
                _selectedTargetId = p['targetId'].toString();
                _selectedPonPort = p['ponPort'].toString();
                _subTab = 'onts';
              });
              _load();
            },
            title: Text('${p['oltName']} • ${p['ponPort']}', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800)),
            subtitle: Text(
              'Total: ${p['totalRegisteredOnts']} | Online: ${p['onlineOnts']} | Offline: ${p['offlineOnts']} | LOS: ${p['losOnts']}\nAvg RX: ${valOrUnavailable(p['avgRxDbm'], ' dBm')} | Min: ${valOrUnavailable(p['minRxDbm'], ' dBm')}',
              style: const TextStyle(fontSize: 11),
            ),
            trailing: OntStatusChip((p['operStatus'] ?? 'unknown').toString()),
          ),
        );
      },
    );
  }

  Widget _buildOntList() {
    if (_onts.isEmpty) {
      return ListView(children: const [Padding(padding: EdgeInsets.all(28), child: Center(child: Text('No ONTs match current filters.')))]);
    }
    return ListView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: _onts.length,
      itemBuilder: (_, i) {
        final row = _onts[i];
        return Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: InkWell(
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => OntDetailScreen(
                    api: widget.api,
                    targetId: row['targetId'].toString(),
                    ponPort: row['ponPort'].toString(),
                    onuIndex: row['ontId'].toString(),
                  ),
                ),
              );
            },
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          valOrUnavailable(row['customerName'] ?? row['ontName']),
                          style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800),
                        ),
                      ),
                      OntStatusChip((row['status'] ?? 'offline').toString()),
                    ],
                  ),
                  const SizedBox(height: 3),
                  Text(
                    '${row['oltName']} • ${row['ponPort']} #${row['ontId']} • SN: ${valOrUnavailable(row['serialNumber'])}',
                    style: const TextStyle(fontSize: 11, color: Color(0xFF475569)),
                  ),
                  Text(
                    'MAC: ${valOrUnavailable(row['macAddress'])} • PPPoE: ${valOrUnavailable(row['pppoeUsername'])}',
                    style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      OpticalPowerChip(row['ontRxPowerDbm'], bucket: row['healthBucket']?.toString()),
                      DistanceGreenBadge(row['distanceMeters']),
                      Text(
                        'OLT RX: ${valOrUnavailable(row['oltRxPowerDbm'], ' dBm')}',
                        style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w600, color: Color(0xFF475569)),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
