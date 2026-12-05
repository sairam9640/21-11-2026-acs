import 'package:flutter/material.dart';
import '../services/noc_api.dart';
import '../widgets/noc_charts.dart';
import 'ont_detail_screen.dart';

class BroadbandDetailScreen extends StatefulWidget {
  final NocApi api;
  final String? initialQuery;

  const BroadbandDetailScreen({super.key, required this.api, this.initialQuery});

  @override
  State<BroadbandDetailScreen> createState() => _BroadbandDetailScreenState();
}

class _BroadbandDetailScreenState extends State<BroadbandDetailScreen> {
  final _queryCtrl = TextEditingController();
  bool _loading = false;
  String? _error;
  Map<String, dynamic>? _data;

  @override
  void initState() {
    super.initState();
    if (widget.initialQuery != null && widget.initialQuery!.trim().isNotEmpty) {
      _queryCtrl.text = widget.initialQuery!.trim();
      _lookup();
    }
  }

  @override
  void dispose() {
    _queryCtrl.dispose();
    super.dispose();
  }

  Future<void> _lookup() async {
    final q = _queryCtrl.text.trim();
    if (q.isEmpty) {
      setState(() => _error = 'Please enter registered customer number, account, PPPoE, MAC, or serial.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await widget.api.broadbandLookup(q);
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res['success'] == true) {
        _data = res;
      } else {
        _data = null;
        _error = (res['error'] ?? 'Customer not found').toString();
      }
    });
  }

  String _fmtUptime(dynamic secRaw) {
    if (secRaw is! num || secRaw <= 0) return 'Unavailable';
    final s = secRaw.toInt();
    final d = s ~/ 86400;
    final h = ((s % 86400) ~/ 3600).toString().padLeft(2, '0');
    final m = ((s % 3600) ~/ 60).toString().padLeft(2, '0');
    final sec = (s % 60).toString().padLeft(2, '0');
    return '${d}d $h:$m:$sec';
  }

  String _fmtDateTime(dynamic isoRaw) {
    if (isoRaw == null || isoRaw.toString().trim().isEmpty) return 'Unavailable';
    final dt = DateTime.tryParse(isoRaw.toString())?.toLocal();
    if (dt == null) return isoRaw.toString();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final day = dt.day.toString().padLeft(2, '0');
    final mon = months[(dt.month - 1).clamp(0, 11)];
    final yr = dt.year;
    final hour12 = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
    final min = dt.minute.toString().padLeft(2, '0');
    final sec = dt.second.toString().padLeft(2, '0');
    final ampm = dt.hour >= 12 ? 'PM' : 'AM';
    return '$day $mon $yr, ${hour12.toString().padLeft(2, '0')}:$min:$sec $ampm';
  }

  @override
  Widget build(BuildContext context) {
    final gen = (_data?['general'] as Map<String, dynamic>?) ?? {};
    final olt = (_data?['olt'] as Map<String, dynamic>?) ?? {};
    final net = (_data?['internetAndWifi'] as Map<String, dynamic>?) ?? {};
    final clients = List<Map<String, dynamic>>.from(net['connectedClients'] ?? []);
    final pppProfiles = List<Map<String, dynamic>>.from(net['pppProfiles'] ?? []);
    final lastReportIso = net['lastReportingTime'] ?? gen['lastReportingTime'] ?? olt['lastPollTime'];

    final custStatusRaw = (gen['status'] ?? 'inactive').toString().toLowerCase();
    final custActive = custStatusRaw == 'active';
    final oltStatusRaw = (olt['status'] ?? 'offline').toString().toLowerCase();
    final oltUp = oltStatusRaw == 'online' || oltStatusRaw == 'up';
    final netConnected = net['connected'] == true;
    final wifiConnected = net['wifiConnected'] == true;

    final outAmt = (gen['outstandingAmount'] is num) ? (gen['outstandingAmount'] as num).toDouble() : null;
    final rxVal = (olt['ontRxPowerDbm'] is num) ? (olt['ontRxPowerDbm'] as num).toDouble() : null;
    final rxColor = rxVal == null
        ? const Color(0xFF64748B)
        : rxVal < -27
            ? const Color(0xFFDC2626)
            : rxVal < -25
                ? const Color(0xFFD97706)
                : const Color(0xFF15803D);

    return Scaffold(
      backgroundColor: const Color(0xFFF3F6FB),
      appBar: AppBar(
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF0F172A),
        elevation: 1,
        title: const Text(
          'BROADBAND DETAIL',
          style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800, letterSpacing: 0.4),
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.home_rounded, color: Color(0xFF336699), size: 26),
            onPressed: () => Navigator.of(context).pop(),
            tooltip: 'Home',
          ),
        ],
      ),
      body: Column(
        children: [
          Container(
            width: double.infinity,
            color: Colors.white,
            child: Column(
              children: [
                const Divider(height: 1, color: Color(0xFFE2E8F0)),
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Column(
                    children: [
                      const Text(
                        'FTTH / BROADBAND',
                        style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF1E293B), letterSpacing: 0.4),
                      ),
                      const SizedBox(height: 8),
                      Container(width: 110, height: 2.5, color: const Color(0xFF1E4C8A)),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(12),
              children: [
                // Search Card matching uploaded design
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: const Color(0xFFCBD5E1)),
                    boxShadow: const [BoxShadow(color: Color(0x0F000000), blurRadius: 8, offset: Offset(0, 2))],
                  ),
                  child: Column(
                    children: [
                      const Text(
                        'Please Enter Registered Telephone / Mobile Number',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF1E293B)),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: Container(
                              height: 44,
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(24),
                                border: Border.all(color: const Color(0xFFCBD5E1)),
                                boxShadow: const [BoxShadow(color: Color(0x0A000000), blurRadius: 4, offset: Offset(0, 1))],
                              ),
                              child: TextField(
                                controller: _queryCtrl,
                                onSubmitted: (_) => _lookup(),
                                decoration: const InputDecoration(
                                  hintText: 'Telephone / Mobile / Account / SN',
                                  hintStyle: TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                                  prefixIcon: Icon(Icons.search_rounded, color: Color(0xFFDB2777), size: 20),
                                  border: InputBorder.none,
                                  contentPadding: EdgeInsets.symmetric(vertical: 11),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          ElevatedButton(
                            onPressed: _loading ? null : _lookup,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF1E4C8A),
                              foregroundColor: Colors.white,
                              minimumSize: const Size(82, 44),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                            ),
                            child: _loading
                                ? const SizedBox(
                                    width: 16,
                                    height: 16,
                                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                  )
                                : const Text('Submit', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),

          if (_error != null)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF2F2),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFFECACA)),
              ),
              child: Text(
                _error!,
                style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFFB91C1C)),
              ),
            ),

          if (_data != null) ...[
            // Last Reporting Time Status Bar (with Refresh trigger)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
              decoration: BoxDecoration(
                color: const Color(0xFFEFF6FF),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFBFDBFE)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.schedule_rounded, size: 17, color: Color(0xFF1D4ED8)),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'LAST REPORTING TIME (DATE & TIME)',
                          style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: Color(0xFF1E40AF), letterSpacing: 0.4),
                        ),
                        const SizedBox(height: 1),
                        Text(
                          _fmtDateTime(lastReportIso),
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                        ),
                      ],
                    ),
                  ),
                  InkWell(
                    onTap: _loading ? null : _lookup,
                    borderRadius: BorderRadius.circular(8),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFF93C5FD)),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.refresh_rounded, size: 14, color: _loading ? const Color(0xFF94A3B8) : const Color(0xFF1D4ED8)),
                          const SizedBox(width: 4),
                          const Text('Refresh', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF1D4ED8))),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),

            // 1. CUSTOMER GENERAL INFORMATION
            _sectionBox(
              title: 'CUSTOMER GENERAL INFORMATION',
              children: [
                Padding(
                  padding: const EdgeInsets.all(10),
                  child: Column(
                    children: [
                      _iconLine(Icons.person_outline_rounded, const Color(0xFF2563EB), valOrUnavailable(gen['fullName']), bold: true),
                      const SizedBox(height: 6),
                      _iconLine(Icons.home_outlined, const Color(0xFFB91C1C), valOrUnavailable(gen['address'])),
                      const SizedBox(height: 6),
                      _iconLine(Icons.phone_outlined, const Color(0xFF9D174D), valOrUnavailable(gen['phone'])),
                    ],
                  ),
                ),
                _tableRow('Telephone', valOrUnavailable(gen['telephone'])),
                _tableRow('BbuserId', valOrUnavailable(gen['bbUserId'])),
                _tableRow(
                  'Status',
                  custStatusRaw.toUpperCase(),
                  valueColor: custActive ? const Color(0xFF15803D) : const Color(0xFFDC2626),
                  valueBold: true,
                ),
                _tableRow(
                  'Outstanding',
                  outAmt == null
                      ? 'Unavailable'
                      : outAmt > 0
                          ? '₹ ${outAmt.toStringAsFixed(2)} (Pending)'
                          : '₹ 0.00 (Paid / Clear)',
                  valueColor: (outAmt ?? 0) > 0 ? const Color(0xFFDC2626) : const Color(0xFF15803D),
                  valueBold: true,
                ),
                _tableRow('StaticIp', gen['staticIp'] != null && gen['staticIp'].toString().isNotEmpty ? gen['staticIp'].toString() : 'No Static Ip'),
                _tableRow('Plan', valOrUnavailable(gen['planName'], gen['monthlyFee'] != null ? ' (@Rs${gen['monthlyFee']}/-)' : '')),
                _tableRow('Bandwidth', valOrUnavailable(gen['bandwidth'])),
                _tableRow('VLAN ID', gen['vlanId'] != null ? 'VLAN ${gen['vlanId']}' : 'Unavailable'),
              ],
            ),
            const SizedBox(height: 12),

            // 2. CUSTOMER OLT INFORMATION
            _sectionBox(
              title: 'CUSTOMER OLT INFORMATION',
              children: [
                _tableRow('Franchisee', valOrUnavailable(olt['networkName'])),
                _tableRow('Port', valOrUnavailable(olt['port'])),
                _tableRow('Ontmac', valOrUnavailable(olt['ontMac'])),
                _tableRow(
                  'Status',
                  oltUp ? 'Up' : oltStatusRaw.toUpperCase(),
                  valueColor: oltUp ? const Color(0xFF15803D) : const Color(0xFFDC2626),
                  valueBold: true,
                ),
                _tableRow('Pon', valOrUnavailable(olt['ponPort'])),
                _tableRow(
                  'Distance',
                  (olt['distanceMeters'] is num && (olt['distanceMeters'] as num) > 0)
                      ? '${(olt['distanceMeters'] as num).toInt()} (meters)'
                      : 'Unavailable',
                  valueColor: const Color(0xFF15803D),
                  valueBold: true,
                ),
                _tableRow(
                  'Onu Tx-power',
                  olt['ontTxPowerDbm'] != null ? '${olt['ontTxPowerDbm']} (dBm)' : 'Unavailable',
                  valueColor: const Color(0xFF15803D),
                  valueBold: true,
                ),
                _tableRow(
                  'Onu Rx-power',
                  olt['ontRxPowerDbm'] != null ? '${olt['ontRxPowerDbm']} (dBm)' : 'Unavailable',
                  valueColor: rxColor,
                  valueBold: true,
                ),
                _tableRow(
                  'Onu Temp',
                  olt['opticalTempC'] != null ? '${olt['opticalTempC']} (°C)' : 'Unavailable',
                  valueColor: const Color(0xFF15803D),
                  valueBold: true,
                ),
                _tableRow(
                  'Onu Volt',
                  olt['opticalVoltageV'] != null ? '${olt['opticalVoltageV']} (V)' : 'Unavailable',
                  valueColor: const Color(0xFF15803D),
                  valueBold: true,
                ),
                _tableRow(
                  'Onu Bias',
                  olt['laserBiasMa'] != null ? '${olt['laserBiasMa']} (mA)' : 'Unavailable',
                  valueColor: const Color(0xFF15803D),
                  valueBold: true,
                ),
                _tableRow('Serial Number', valOrUnavailable(olt['serialNumber'])),
                _tableRow('VLAN', olt['vlanId'] != null ? '${olt['vlanId']}' : 'Unavailable'),
                _tableRow('Olt Rx-power', olt['oltRxPowerDbm'] != null ? '${olt['oltRxPowerDbm']} (dBm)' : 'Not Supported'),
                if (olt['targetId'] != null && olt['ponPort'] != null && olt['ontId'] != null)
                  Padding(
                    padding: const EdgeInsets.all(10),
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => OntDetailScreen(
                              api: widget.api,
                              targetId: olt['targetId'].toString(),
                              ponPort: olt['ponPort'].toString(),
                              onuIndex: olt['ontId'].toString(),
                            ),
                          ),
                        );
                      },
                      icon: const Icon(Icons.show_chart_rounded, size: 16),
                      label: const Text('Open Full ONT Optical History & Telemetry', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 12),

            // 3. CUSTOMER INTERNET INFORMATION
            _sectionBox(
              title: 'CUSTOMER INTERNET INFORMATION',
              children: [
                _tableRow(
                  'Status',
                  netConnected
                      ? 'Connected With Session Uptime ${_fmtUptime(net['sessionUptimeSeconds'])}'
                      : 'Disconnected / Offline',
                  valueColor: netConnected ? const Color(0xFF15803D) : const Color(0xFFDC2626),
                  valueBold: true,
                ),
                _tableRow(
                  'Speed',
                  net['rxMbps'] != null || net['txMbps'] != null
                      ? '↓ ${net['rxMbps'] ?? 0} Mbps / ↑ ${net['txMbps'] ?? 0} Mbps'
                      : 'Unavailable',
                  valueColor: const Color(0xFF15803D),
                  valueBold: true,
                ),
                _tableRow(
                  'Last Reported',
                  _fmtDateTime(lastReportIso),
                  valueColor: const Color(0xFF1D4ED8),
                  valueBold: true,
                ),
                if (net['deviceLastInform'] != null)
                  _tableRow('Device Inform', _fmtDateTime(net['deviceLastInform'])),
                _tableRow(
                  'WAN / PPPoE',
                  '${valOrUnavailable(net['wanConnectionType'])} (${valOrUnavailable(net['wanStatus'])})',
                  valueColor: (net['wanStatus']?.toString().toLowerCase() == 'connected')
                      ? const Color(0xFF15803D)
                      : const Color(0xFFD97706),
                  valueBold: true,
                ),
                _tableRow('PPPoE Username', valOrUnavailable(net['pppoeUsername'] ?? gen['bbUserId'])),
                _tableRow(
                  'WAN VLAN',
                  net['wanVlanId'] != null ? 'VLAN ${net['wanVlanId']}' : 'Untagged / Unavailable',
                ),
                _tableRow('WAN IP', valOrUnavailable(net['wanIp'])),
                _tableRow(
                  'Wi-Fi Status',
                  wifiConnected
                      ? 'Connected (${net['connectedClientsCount'] ?? 0} Clients Active)'
                      : net['wifi24Enabled'] == false && net['wifi5gEnabled'] == false
                          ? 'Wi-Fi Radio Disabled'
                          : 'Disconnected (${net['connectedClientsCount'] ?? 0} Clients)',
                  valueColor: wifiConnected ? const Color(0xFF15803D) : const Color(0xFFDC2626),
                  valueBold: true,
                ),
                _tableRow(
                  'Wi-Fi 2.4 GHz',
                  net['wifi24Ssid'] != null
                      ? '${net['wifi24Ssid']} (${net['wifi24Enabled'] == true ? 'ON' : 'OFF'})'
                      : 'Unavailable',
                ),
                _tableRow(
                  'Wi-Fi 5 GHz',
                  net['wifi5gSsid'] != null
                      ? '${net['wifi5gSsid']} (${net['wifi5gEnabled'] == true ? 'ON' : 'OFF'})'
                      : 'Unavailable',
                ),
                if (pppProfiles.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(10, 8, 10, 4),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'WAN / PPP Profiles (Router Tree):',
                          style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Color(0xFF334155)),
                        ),
                        const SizedBox(height: 4),
                        ...pppProfiles.map(
                          (w) => Padding(
                            padding: const EdgeInsets.symmetric(vertical: 2),
                            child: Text(
                              '• ${w['name'] ?? 'WAN'} [${w['connectionType'] ?? 'WAN'}${w['vlanId'] != null ? ' • VLAN ${w['vlanId']}' : ''}] • ${w['status'] ?? 'Unknown'}${w['pppoeUsername'] != null && w['pppoeUsername'].toString().isNotEmpty ? ' • ${w['pppoeUsername']}' : ''}${w['ipAddress'] != null && w['ipAddress'].toString().isNotEmpty ? ' (${w['ipAddress']})' : ''}',
                              style: const TextStyle(fontSize: 11, color: Color(0xFF334155)),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                if (clients.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.all(10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Connected Wi-Fi / LAN Devices (${clients.length}):',
                          style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Color(0xFF334155)),
                        ),
                        const SizedBox(height: 4),
                        ...clients.map(
                          (c) => Padding(
                            padding: const EdgeInsets.symmetric(vertical: 2),
                            child: Text(
                              '• ${c['hostname'] ?? c['mac']} (${c['interfaceType'] ?? 'Wi-Fi'}${c['signalDbm'] != null ? ' • ${c['signalDbm']} dBm' : ''}) • ${c['ip'] ?? 'No IP'}',
                              style: const TextStyle(fontSize: 11, color: Color(0xFF475569)),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _sectionBox({required String title, required List<Widget> children}) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFF94A3B8)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            margin: const EdgeInsets.all(8),
            padding: const EdgeInsets.symmetric(vertical: 9, horizontal: 10),
            decoration: BoxDecoration(
              color: const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0xFFCBD5E1)),
            ),
            child: Text(
              title,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
            ),
          ),
          ...children,
        ],
      ),
    );
  }

  Widget _iconLine(IconData icon, Color iconColor, String text, {bool bold = false}) {
    return Row(
      children: [
        Container(
          width: 24,
          height: 24,
          decoration: BoxDecoration(
            color: iconColor.withValues(alpha: 0.1),
            shape: BoxShape.circle,
          ),
          child: Icon(icon, size: 14, color: iconColor),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: bold ? FontWeight.w800 : FontWeight.w600,
              color: const Color(0xFF0F172A),
            ),
          ),
        ),
      ],
    );
  }

  Widget _tableRow(
    String label,
    String value, {
    Color valueColor = const Color(0xFF0F172A),
    bool valueBold = false,
  }) {
    return Container(
      decoration: const BoxDecoration(
        border: Border(top: BorderSide(color: Color(0xFFE2E8F0))),
      ),
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              width: 118,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
              decoration: const BoxDecoration(
                border: Border(right: BorderSide(color: Color(0xFFE2E8F0))),
              ),
              child: Text(
                label,
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF1E293B)),
              ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
                child: Text(
                  value,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: valueBold ? FontWeight.w800 : FontWeight.w600,
                    color: valueColor,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
