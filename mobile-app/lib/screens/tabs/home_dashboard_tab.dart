import 'package:flutter/material.dart';
import '../../services/noc_api.dart';
import '../../widgets/noc_charts.dart';
import '../broadband_detail_screen.dart';

class HomeDashboardTab extends StatelessWidget {
  final NocApi api;
  final Map<String, dynamic>? dashData;
  final Map<String, dynamic>? featuredOnt;
  final List<Map<String, dynamic>> alerts;
  final TextEditingController searchCtrl;
  final DateTime lastUpdated;
  final bool loading;
  final VoidCallback onRefresh;
  final VoidCallback onSearch;
  final void Function(int tabIndex, {String? networkSubTab, String? ontStatus, String? ontSignal}) onNavigate;

  const HomeDashboardTab({
    super.key,
    required this.api,
    required this.dashData,
    required this.featuredOnt,
    required this.alerts,
    required this.searchCtrl,
    required this.lastUpdated,
    required this.loading,
    required this.onRefresh,
    required this.onSearch,
    required this.onNavigate,
  });

  @override
  Widget build(BuildContext context) {
    final kpis = (dashData?['kpis'] as Map<String, dynamic>?) ?? {};
    final charts = (dashData?['charts'] as Map<String, dynamic>?) ?? {};
    final totalOlts = (kpis['totalOlts'] as num?)?.toInt() ?? 0;
    final onlineOlts = (kpis['onlineOlts'] as num?)?.toInt() ?? 0;
    final offlineOlts = (kpis['offlineOlts'] as num?)?.toInt() ?? 0;
    final totalOnts = (kpis['totalOnts'] as num?)?.toInt() ?? 0;
    final onlineOnts = (kpis['onlineOnts'] as num?)?.toInt() ?? 0;
    final offlineOnts = (kpis['offlineOnts'] as num?)?.toInt() ?? 0;
    final losOnts = (kpis['losOnts'] as num?)?.toInt() ?? 0;
    final dyingGaspOnts = (kpis['dyingGaspOnts'] as num?)?.toInt() ?? 0;
    final criticalOnts = (kpis['criticalOnts'] as num?)?.toInt() ?? 0;
    final warningOnts = (kpis['warningOnts'] as num?)?.toInt() ?? 0;

    final oltPct = totalOlts > 0 ? ((onlineOlts / totalOlts) * 100).toStringAsFixed(1) : '0.0';
    final histRaw = List<Map<String, dynamic>>.from(charts['opticalPowerHistory'] ?? []);
    final availSeries = histRaw.isEmpty
        ? <double>[double.tryParse(oltPct) ?? 0.0]
        : histRaw
            .map((h) => totalOnts > 0
                ? (((h['onlineOnus'] as num?)?.toDouble() ?? 0.0) / totalOnts) * 100.0
                : (double.tryParse(oltPct) ?? 0.0))
            .toList();

    final distRaw = List<Map<String, dynamic>>.from(charts['opticalPowerDistribution'] ?? []);
    final normalCount = distRaw.isNotEmpty ? ((distRaw[0]['value'] as num?)?.toInt() ?? 0) : 0;

    final timeStr =
        '${(lastUpdated.hour % 12 == 0 ? 12 : lastUpdated.hour % 12)}:${lastUpdated.minute.toString().padLeft(2, '0')}:${lastUpdated.second.toString().padLeft(2, '0')} ${lastUpdated.hour >= 12 ? 'PM' : 'AM'}';

    return RefreshIndicator(
      onRefresh: () async => onRefresh(),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 20),
        children: [
          // 1. Welcome & Live Monitoring Status Header
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Welcome, ${api.session?.fullName ?? 'NOC Operator'}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                    ),
                    const Text(
                      'Network Operations Center',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569)),
                    ),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: const Color(0xFFD1FAE5),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: const Color(0xFF86EFAC)),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.circle, size: 8, color: NocPalette.emerald),
                        SizedBox(width: 5),
                        Text(
                          'Live Monitoring',
                          style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF065F46)),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 4),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text('Last Updated: $timeStr', style: const TextStyle(fontSize: 10, color: Color(0xFF64748B))),
                      const SizedBox(width: 4),
                      InkWell(
                        onTap: onRefresh,
                        child: Icon(
                          Icons.refresh_rounded,
                          size: 16,
                          color: loading ? const Color(0xFF94A3B8) : NocPalette.primaryBlue,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 10),

          // 2. Pill Customer Search Bar + Blue Search Button
          Row(
            children: [
              Expanded(
                child: Container(
                  height: 44,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(color: NocPalette.cardBorder),
                    boxShadow: const [BoxShadow(color: Color(0x0A0B4EC9), blurRadius: 6, offset: Offset(0, 2))],
                  ),
                  child: TextField(
                    controller: searchCtrl,
                    onSubmitted: (_) => onSearch(),
                    decoration: const InputDecoration(
                      hintText: 'Search Customer by Number / MAC / SN...',
                      hintStyle: TextStyle(fontSize: 12.5, color: Color(0xFF64748B)),
                      prefixIcon: Icon(Icons.search_rounded, color: Color(0xFF334155)),
                      border: InputBorder.none,
                      contentPadding: EdgeInsets.symmetric(vertical: 12),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton(
                onPressed: onSearch,
                style: ElevatedButton.styleFrom(
                  backgroundColor: NocPalette.brightBlue,
                  foregroundColor: Colors.white,
                  elevation: 1,
                  minimumSize: const Size(82, 44),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                child: const Text('Search', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
              ),
            ],
          ),
          const SizedBox(height: 10),

          // 3. Quick Actions — Broadband Details prominently above fold + Featured ONT Preview
          const Row(
            children: [
              Icon(Icons.bolt_rounded, size: 17, color: NocPalette.brightBlue),
              SizedBox(width: 4),
              Text('Quick Actions', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
            ],
          ),
          const SizedBox(height: 6),
          InkWell(
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => BroadbandDetailScreen(api: api),
                ),
              );
            },
            borderRadius: BorderRadius.circular(14),
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFFF3F8FF),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: const Color(0xFF93C5FD), width: 1.3),
                boxShadow: const [BoxShadow(color: Color(0x0F1E4C8A), blurRadius: 6, offset: Offset(0, 2))],
              ),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: const Color(0xFF1E4C8A),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(Icons.manage_search_rounded, color: Colors.white, size: 22),
                  ),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Broadband Details',
                          style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                        ),
                        SizedBox(height: 2),
                        Text(
                          'Tap to search Customer Telephone / Mobile & view OLT / Optical / Wi-Fi details',
                          style: TextStyle(fontSize: 11, color: Color(0xFF475569)),
                        ),
                      ],
                    ),
                  ),
                  const Icon(Icons.arrow_forward_ios_rounded, size: 16, color: Color(0xFF1E4C8A)),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),

          // 3b. Featured ONT Live Preview Card
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFFF3F8FF),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFFC5DCFA)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.wifi_rounded, size: 17, color: NocPalette.brightBlue),
                    const SizedBox(width: 6),
                    const Expanded(
                      child: Text(
                        'Live ONT Preview',
                        style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                      ),
                    ),
                    InkWell(
                      onTap: () {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => BroadbandDetailScreen(api: api),
                          ),
                        );
                      },
                      borderRadius: BorderRadius.circular(8),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: const Color(0xFF1E4C8A),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Text(
                          'Open Search →',
                          style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Colors.white),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                if (featuredOnt == null)
                  const Text(
                    'No subscriber / ONT record matched yet. Add or poll an OLT in Network tab.',
                    style: TextStyle(fontSize: 11.5, color: Color(0xFF64748B)),
                  )
                else
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        flex: 6,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            _pair('Customer No', valOrUnavailable(featuredOnt!['customerAccountNumber'] ?? featuredOnt!['serialNumber'])),
                            _pair('Name', valOrUnavailable(featuredOnt!['customerName'] ?? featuredOnt!['ontName'])),
                            _pair('PPPoE / PON', valOrUnavailable(featuredOnt!['pppoeUsername'] ?? '${featuredOnt!['oltName']} • ${featuredOnt!['ponPort']}')),
                          ],
                        ),
                      ),
                      Container(width: 1, height: 52, color: const Color(0xFFD5E4F7), margin: const EdgeInsets.symmetric(horizontal: 8)),
                      Expanded(
                        flex: 5,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Icon(
                                  Icons.circle,
                                  size: 8,
                                  color: featuredOnt!['status'] == 'online' ? NocPalette.emerald : NocPalette.red,
                                ),
                                const SizedBox(width: 4),
                                Text(
                                  (featuredOnt!['status'] ?? 'offline').toString().toUpperCase(),
                                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800),
                                ),
                              ],
                            ),
                            const SizedBox(height: 3),
                            Text(
                              '↓${(featuredOnt!['rxMbps'] ?? 0).toString()} / ↑${(featuredOnt!['txMbps'] ?? 0).toString()} Mbps',
                              style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                            ),
                            const SizedBox(height: 3),
                            DistanceGreenBadge(featuredOnt!['distanceMeters']),
                          ],
                        ),
                      ),
                    ],
                  ),
              ],
            ),
          ),
          const SizedBox(height: 10),

          // 4. 4x2 KPI Tile Grid Matching Screenshot
          GridView.count(
            crossAxisCount: 4,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 7,
            crossAxisSpacing: 7,
            childAspectRatio: 0.96,
            children: [
              _kpiTile('Total OLTs', '$totalOlts', Icons.dns_rounded, const Color(0xFF2563EB), () => onNavigate(1, networkSubTab: 'olts')),
              _kpiTile('OLT Online', '$onlineOlts', Icons.check_circle_rounded, NocPalette.emerald, () => onNavigate(1, networkSubTab: 'olts')),
              _kpiTile('OLT Offline', '$offlineOlts', Icons.cancel_rounded, NocPalette.red, () => onNavigate(1, networkSubTab: 'olts')),
              _kpiTile('Total ONTs', '$totalOnts', Icons.groups_rounded, const Color(0xFF6366F1), () => onNavigate(1, networkSubTab: 'onts')),
              _kpiTile('ONT Online', '$onlineOnts', Icons.check_circle_rounded, NocPalette.emerald, () => onNavigate(1, networkSubTab: 'onts', ontStatus: 'online')),
              _kpiTile('ONT Offline', '$offlineOnts', Icons.cancel_rounded, NocPalette.red, () => onNavigate(1, networkSubTab: 'onts', ontStatus: 'offline')),
              _kpiTile('LOS', '$losOnts', Icons.warning_rounded, NocPalette.amber, () => onNavigate(1, networkSubTab: 'onts', ontStatus: 'los')),
              _kpiTile('Critical', '$criticalOnts', Icons.error_rounded, const Color(0xFFDC2626), () => onNavigate(1, networkSubTab: 'onts', ontSignal: 'critical')),
            ],
          ),
          const SizedBox(height: 10),

          // 5. OLT Availability + ONT Status Distribution (Side-by-side)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: NocSectionCard(
                  title: 'OLT Availability',
                  icon: Icons.bar_chart_rounded,
                  trailing: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(color: NocPalette.emerald, borderRadius: BorderRadius.circular(12)),
                    child: Text('$oltPct%', style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w800)),
                  ),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          NocDonutWidget(
                            centerTitle: '$oltPct%',
                            centerSub: 'Online',
                            segments: [
                              DonutSegment('Online', onlineOlts, NocPalette.emerald),
                              DonutSegment('Offline', offlineOlts, NocPalette.red),
                            ],
                          ),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _dotLegend('Online', '$onlineOlts', NocPalette.emerald),
                                const SizedBox(height: 4),
                                _dotLegend('Offline', '$offlineOlts', NocPalette.red),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      SizedBox(
                        height: 42,
                        child: CustomPaint(
                          painter: AvailabilityLinePainter(availSeries),
                          child: const SizedBox.expand(),
                        ),
                      ),
                      const Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('1h', style: TextStyle(fontSize: 9, color: Color(0xFF64748B))),
                          Text('6h', style: TextStyle(fontSize: 9, color: Color(0xFF64748B))),
                          Text('12h', style: TextStyle(fontSize: 9, color: Color(0xFF64748B))),
                          Text('24h', style: TextStyle(fontSize: 9, color: Color(0xFF64748B))),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: NocSectionCard(
                  title: 'ONT Status',
                  icon: Icons.pie_chart_rounded,
                  child: Column(
                    children: [
                      Row(
                        children: [
                          NocDonutWidget(
                            centerTitle: '$totalOnts',
                            centerSub: 'Total',
                            segments: [
                              DonutSegment('Online', onlineOnts, NocPalette.emerald),
                              DonutSegment('Offline', offlineOnts, NocPalette.red),
                              DonutSegment('LOS', losOnts, NocPalette.amber),
                              DonutSegment('Dying Gasp', dyingGaspOnts, NocPalette.purple),
                            ],
                          ),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                _dotLegend('Online', '$onlineOnts', NocPalette.emerald),
                                _dotLegend('Offline', '$offlineOnts', NocPalette.red),
                                _dotLegend('LOS', '$losOnts', NocPalette.amber),
                                _dotLegend('D.Gasp', '$dyingGaspOnts', NocPalette.purple),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),

          // 6. Optical Power Distribution + Network Events (Side-by-side)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: NocSectionCard(
                  title: 'Optical Power Dist.',
                  icon: Icons.equalizer_rounded,
                  child: _opticalBars([
                    ('Normal', normalCount, NocPalette.brightBlue),
                    ('Warn', warningOnts, NocPalette.amber),
                    ('Crit', criticalOnts, NocPalette.red),
                    ('LOS', losOnts, const Color(0xFF64748B)),
                  ]),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: NocSectionCard(
                  title: 'Network Events',
                  icon: Icons.warning_amber_rounded,
                  trailing: InkWell(
                    onTap: () => onNavigate(3),
                    child: const Text('View All →', style: TextStyle(color: Color(0xFF93C5FD), fontSize: 10, fontWeight: FontWeight.w700)),
                  ),
                  child: alerts.isEmpty
                      ? const Padding(
                          padding: EdgeInsets.symmetric(vertical: 18),
                          child: Text('No active unacknowledged alarms.', style: TextStyle(fontSize: 10.5, color: Color(0xFF64748B))),
                        )
                      : Column(
                          children: alerts.take(4).map((ev) {
                            final sev = (ev['severity'] ?? 'info').toString();
                            final col = sev == 'critical'
                                ? NocPalette.red
                                : sev == 'warning'
                                    ? NocPalette.amber
                                    : NocPalette.emerald;
                            return Padding(
                              padding: const EdgeInsets.symmetric(vertical: 3),
                              child: Row(
                                children: [
                                  Icon(Icons.circle, size: 7, color: col),
                                  const SizedBox(width: 5),
                                  Expanded(
                                    child: Text(
                                      '${fmtShortTime(ev['createdAt']?.toString())} ${ev['message'] ?? ev['eventType'] ?? ''}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600),
                                    ),
                                  ),
                                ],
                              ),
                            );
                          }).toList(),
                        ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          // 7. Quick Access (All 4 Original Tiles + Broadband Details Box)
          const Row(
            children: [
              Icon(Icons.bolt_rounded, size: 17, color: NocPalette.brightBlue),
              SizedBox(width: 4),
              Text('Quick Access', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
            ],
          ),
          const SizedBox(height: 8),
          InkWell(
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => BroadbandDetailScreen(api: api)),
            ),
            borderRadius: BorderRadius.circular(12),
            child: Container(
              width: double.infinity,
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFF93C5FD), width: 1.2),
                boxShadow: const [BoxShadow(color: Color(0x0A0B4EC9), blurRadius: 5, offset: Offset(0, 2))],
              ),
              child: const Row(
                children: [
                  CircleAvatar(
                    radius: 17,
                    backgroundColor: Color(0xFFE0F2FE),
                    child: Icon(Icons.manage_search_rounded, size: 20, color: Color(0xFF0284C7)),
                  ),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Broadband Details',
                      style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                    ),
                  ),
                  Icon(Icons.arrow_forward_ios_rounded, size: 15, color: Color(0xFF0284C7)),
                ],
              ),
            ),
          ),
          GridView.count(
            crossAxisCount: 4,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 0.96,
            children: [
              _quickTile('OLT\nManagement', Icons.router_rounded, const Color(0xFF2563EB), () => onNavigate(1, networkSubTab: 'olts')),
              _quickTile('PON\nMonitoring', Icons.cell_tower_rounded, NocPalette.emerald, () => onNavigate(1, networkSubTab: 'pons')),
              _quickTile('ONT\nMonitoring', Icons.monitor_heart_rounded, const Color(0xFF7C3AED), () => onNavigate(1, networkSubTab: 'onts')),
              _quickTile('Alerts', Icons.notifications_active_rounded, NocPalette.amber, () => onNavigate(3)),
            ],
          ),
        ],
      ),
    );
  }

  Widget _pair(String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Row(
        children: [
          SizedBox(width: 68, child: Text('$label:', style: const TextStyle(fontSize: 10.5, color: Color(0xFF64748B)))),
          Expanded(
            child: Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _kpiTile(String label, String val, IconData icon, Color iconColor, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(7),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: NocPalette.cardBorder),
          boxShadow: const [BoxShadow(color: Color(0x080B4EC9), blurRadius: 4, offset: Offset(0, 1))],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Icon(icon, size: 18, color: iconColor),
            Text(
              val,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: Color(0xFF0F172A)),
            ),
            Row(
              children: [
                Expanded(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w700, color: Color(0xFF475569)),
                  ),
                ),
                const Icon(Icons.arrow_forward_rounded, size: 11, color: NocPalette.brightBlue),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _dotLegend(String label, String value, Color color) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Row(
        children: [
          Icon(Icons.circle, size: 7, color: color),
          const SizedBox(width: 4),
          Expanded(
            child: Text(label, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600), overflow: TextOverflow.ellipsis),
          ),
          Text(value, style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800)),
        ],
      ),
    );
  }

  Widget _opticalBars(List<(String, int, Color)> buckets) {
    final maxVal = buckets.fold<int>(1, (acc, e) => e.$2 > acc ? e.$2 : acc);
    return SizedBox(
      height: 82,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        mainAxisAlignment: MainAxisAlignment.spaceAround,
        children: buckets.map((b) {
          final h = b.$2 == 0 ? 6.0 : ((b.$2 / maxVal) * 44.0).clamp(8.0, 44.0);
          return Column(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              Text('${b.$2}', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800)),
              const SizedBox(height: 3),
              Container(
                width: 22,
                height: h,
                decoration: BoxDecoration(color: b.$3, borderRadius: const BorderRadius.vertical(top: Radius.circular(5))),
              ),
              const SizedBox(height: 3),
              Text(b.$1, style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
            ],
          );
        }).toList(),
      ),
    );
  }

  Widget _quickTile(String label, IconData icon, Color color, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: NocPalette.cardBorder),
          boxShadow: const [BoxShadow(color: Color(0x0A0B4EC9), blurRadius: 5, offset: Offset(0, 2))],
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(10)),
              child: Icon(icon, color: color, size: 20),
            ),
            const SizedBox(height: 6),
            Text(
              label,
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, height: 1.15, color: Color(0xFF0F172A)),
            ),
          ],
        ),
      ),
    );
  }
}
