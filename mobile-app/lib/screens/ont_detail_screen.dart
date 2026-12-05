import 'package:flutter/material.dart';
import '../services/noc_api.dart';
import '../widgets/noc_charts.dart';

class OntDetailScreen extends StatefulWidget {
  final NocApi api;
  final String targetId;
  final String ponPort;
  final String onuIndex;

  const OntDetailScreen({
    super.key,
    required this.api,
    required this.targetId,
    required this.ponPort,
    required this.onuIndex,
  });

  @override
  State<OntDetailScreen> createState() => _OntDetailScreenState();
}

class _OntDetailScreenState extends State<OntDetailScreen> {
  String _range = '24h';
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _ont;
  Map<String, dynamic>? _customer;
  Map<String, dynamic>? _tr069;
  List<Map<String, dynamic>> _opticalHistory = [];
  List<Map<String, dynamic>> _events = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await widget.api.getOntDetail(widget.targetId, widget.ponPort, widget.onuIndex, range: _range);
    if (!mounted) return;
    if (res['success'] == true) {
      setState(() {
        _ont = res['ont'] as Map<String, dynamic>?;
        _customer = res['customer'] as Map<String, dynamic>?;
        _tr069 = res['tr069Network'] as Map<String, dynamic>?;
        _opticalHistory = List<Map<String, dynamic>>.from(res['opticalHistory'] ?? []);
        _events = List<Map<String, dynamic>>.from(res['eventHistory'] ?? []);
        _loading = false;
      });
    } else {
      setState(() {
        _error = (res['error'] ?? 'Failed to load ONT telemetry').toString();
        _loading = false;
      });
    }
  }

  Widget _kvRow(String k, String v) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(k, style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.w500)),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              v,
              textAlign: TextAlign.right,
              style: const TextStyle(fontSize: 12, color: Color(0xFF0F172A), fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final o = _ont;
    return DefaultTabController(
      length: 5,
      child: Scaffold(
        backgroundColor: NocPalette.canvasBg,
        appBar: AppBar(
          backgroundColor: NocPalette.primaryBlue,
          foregroundColor: Colors.white,
          title: Text(
            o != null ? '${o['ponPort']} / ONU-${o['ontId']}' : 'ONT Profile',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
          ),
          actions: [
            IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded)),
          ],
          bottom: const TabBar(
            isScrollable: true,
            labelColor: Colors.white,
            unselectedLabelColor: Color(0xFFBFDBFE),
            indicatorColor: NocPalette.cyanHighlight,
            tabs: [
              Tab(text: 'Overview'),
              Tab(text: 'Optical'),
              Tab(text: 'Device'),
              Tab(text: 'Network'),
              Tab(text: 'Events'),
            ],
          ),
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? Center(child: Text(_error!, style: const TextStyle(color: NocPalette.red)))
                : o == null
                    ? const Center(child: Text('ONT record not found'))
                    : TabBarView(
                        children: [
                          // 1. Overview
                          ListView(
                            padding: const EdgeInsets.all(12),
                            children: [
                              Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(color: NocPalette.cardBorder),
                                ),
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            valOrUnavailable(o['customerName'] ?? o['ontName']),
                                            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(
                                            '${o['oltName']} • ${o['ponPort']} #${o['ontId']}',
                                            style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                                          ),
                                        ],
                                      ),
                                    ),
                                    OntStatusChip((o['status'] ?? 'offline').toString()),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 10),
                              NocSectionCard(
                                title: 'ONT Identity & Customer Mapping',
                                icon: Icons.router_rounded,
                                child: Column(
                                  children: [
                                    _kvRow('Serial Number', valOrUnavailable(o['serialNumber'])),
                                    _kvRow('MAC Address', valOrUnavailable(o['macAddress'])),
                                    _kvRow('Customer Name', valOrUnavailable(o['customerName'])),
                                    _kvRow('Customer ID', valOrUnavailable(o['customerAccountNumber'] ?? o['customerId'])),
                                    _kvRow('PPPoE Username', valOrUnavailable(o['pppoeUsername'])),
                                    _kvRow('Phone', valOrUnavailable(_customer?['phone'])),
                                    _kvRow('Last Online', fmtDateTime(o['lastOnlineAt']?.toString())),
                                    _kvRow('Last Offline', fmtDateTime(o['lastOfflineAt']?.toString())),
                                    _kvRow('Last Poll', fmtDateTime(o['lastPollTime']?.toString())),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          // 2. Optical
                          ListView(
                            padding: const EdgeInsets.all(12),
                            children: [
                              GridView.count(
                                crossAxisCount: 2,
                                shrinkWrap: true,
                                physics: const NeverScrollableScrollPhysics(),
                                mainAxisSpacing: 8,
                                crossAxisSpacing: 8,
                                childAspectRatio: 2.1,
                                children: [
                                  _opticalTile('ONT RX Power', o['ontRxPowerDbm']),
                                  _opticalTile('ONT TX Power', o['ontTxPowerDbm']),
                                  _opticalTile('OLT RX Power', o['oltRxPowerDbm']),
                                  _opticalTile('OLT TX Power', o['oltTxPowerDbm']),
                                ],
                              ),
                              const SizedBox(height: 10),
                              NocSectionCard(
                                title: 'Distance & Transceiver Sensors',
                                icon: Icons.sensors_rounded,
                                child: Column(
                                  children: [
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        const Text('Fiber Distance', style: TextStyle(fontSize: 12, color: Color(0xFF64748B))),
                                        DistanceGreenBadge(o['distanceMeters']),
                                      ],
                                    ),
                                    _kvRow('Temperature', valOrUnavailable(o['opticalTempC'], ' °C')),
                                    _kvRow('Voltage', valOrUnavailable(o['opticalVoltageV'], ' V')),
                                    _kvRow('Bias Current', valOrUnavailable(o['laserBiasMa'], ' mA')),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 10),
                              NocSectionCard(
                                title: 'Optical History ($_range)',
                                icon: Icons.show_chart_rounded,
                                trailing: Row(
                                  children: ['1h', '6h', '24h', '7d', '30d'].map((r) {
                                    final active = _range == r;
                                    return InkWell(
                                      onTap: () {
                                        setState(() => _range = r);
                                        _load();
                                      },
                                      child: Container(
                                        margin: const EdgeInsets.only(left: 4),
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                        decoration: BoxDecoration(
                                          color: active ? Colors.white : Colors.white24,
                                          borderRadius: BorderRadius.circular(4),
                                        ),
                                        child: Text(
                                          r,
                                          style: TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w800,
                                            color: active ? NocPalette.darkNavyHeader : Colors.white,
                                          ),
                                        ),
                                      ),
                                    );
                                  }).toList(),
                                ),
                                child: _opticalHistory.isEmpty
                                    ? const Padding(
                                        padding: EdgeInsets.all(20),
                                        child: Center(
                                          child: Text('No optical samples in this window yet.', style: TextStyle(fontSize: 12, color: Color(0xFF64748B))),
                                        ),
                                      )
                                    : SizedBox(
                                        height: 150,
                                        child: CustomPaint(
                                          painter: OpticalMultiLinePainter(_opticalHistory),
                                          child: const SizedBox.expand(),
                                        ),
                                      ),
                              ),
                            ],
                          ),
                          // 3. Device
                          ListView(
                            padding: const EdgeInsets.all(12),
                            children: [
                              NocSectionCard(
                                title: 'Hardware & Firmware',
                                icon: Icons.memory_rounded,
                                child: Column(
                                  children: [
                                    _kvRow('Vendor', valOrUnavailable(_tr069?['manufacturer'] ?? o['vendor'])),
                                    _kvRow('Model', valOrUnavailable(_tr069?['modelName'] ?? o['ontModel'])),
                                    _kvRow('Hardware Version', valOrUnavailable(_tr069?['hardwareVersion'])),
                                    _kvRow('Firmware Version', valOrUnavailable(_tr069?['softwareVersion'])),
                                    _kvRow('OLT Type', valOrUnavailable(o['oltType'])),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          // 4. Network
                          ListView(
                            padding: const EdgeInsets.all(12),
                            children: [
                              NocSectionCard(
                                title: 'TR-069 WAN & Wi-Fi',
                                icon: Icons.wifi_rounded,
                                child: _tr069 == null
                                    ? const Padding(
                                        padding: EdgeInsets.all(16),
                                        child: Text('No matched TR-069 CPE yet.', style: TextStyle(fontSize: 12, color: Color(0xFF64748B))),
                                      )
                                    : Column(
                                        children: [
                                          _kvRow('WAN IP', valOrUnavailable(_tr069?['ipAddress'])),
                                          _kvRow('WAN VLAN', valOrUnavailable(_tr069?['wanVlan'])),
                                          _kvRow('PPPoE User', valOrUnavailable(_tr069?['pppoeUsername'])),
                                          _kvRow('2.4 GHz SSID', valOrUnavailable(_tr069?['wifi24']?['ssid'])),
                                          _kvRow('5 GHz SSID', valOrUnavailable(_tr069?['wifi5g']?['ssid'])),
                                          _kvRow('Connected Clients', '${_tr069?['connectedClientsCount'] ?? 0}'),
                                        ],
                                      ),
                              ),
                            ],
                          ),
                          // 5. Events
                          ListView(
                            padding: const EdgeInsets.all(12),
                            children: _events.isEmpty
                                ? [
                                    const Center(
                                      child: Padding(
                                        padding: EdgeInsets.all(24),
                                        child: Text('No state or optical transitions recorded yet.'),
                                      ),
                                    ),
                                  ]
                                : _events.map((ev) {
                                    return Card(
                                      margin: const EdgeInsets.only(bottom: 8),
                                      child: ListTile(
                                        dense: true,
                                        title: Text((ev['eventType'] ?? 'EVENT').toString(), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                                        subtitle: Text('${ev['details'] ?? ev['message'] ?? ''}\n${fmtDateTime(ev['timestamp']?.toString())}', style: const TextStyle(fontSize: 11)),
                                      ),
                                    );
                                  }).toList(),
                          ),
                        ],
                      ),
      ),
    );
  }

  Widget _opticalTile(String title, dynamic val) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: NocPalette.cardBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(title, style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w600, color: Color(0xFF64748B))),
          const SizedBox(height: 4),
          OpticalPowerChip(val),
        ],
      ),
    );
  }
}
