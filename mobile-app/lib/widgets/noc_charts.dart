import 'dart:math' as math;
import 'package:flutter/material.dart';

class NocPalette {
  static const Color primaryBlue = Color(0xFF0B4EC9);
  static const Color brightBlue = Color(0xFF1D6BE4);
  static const Color darkNavyHeader = Color(0xFF08347A);
  static const Color canvasBg = Color(0xFFEAF2FC);
  static const Color cardBorder = Color(0xFFD6E4F8);
  static const Color emerald = Color(0xFF10B981);
  static const Color red = Color(0xFFEF4444);
  static const Color amber = Color(0xFFF59E0B);
  static const Color purple = Color(0xFF8B5CF6);
  static const Color cyanHighlight = Color(0xFF38BDF8);
}

String valOrUnavailable(dynamic val, [String suffix = '']) {
  if (val == null || val.toString().trim().isEmpty) return 'Unavailable';
  return '$val$suffix';
}

String fmtShortTime(String? iso) {
  if (iso == null || iso.isEmpty) return '--:--';
  final dt = DateTime.tryParse(iso)?.toLocal();
  if (dt == null) return '--:--';
  final h = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
  final m = dt.minute.toString().padLeft(2, '0');
  final ampm = dt.hour >= 12 ? 'PM' : 'AM';
  return '$h:$m $ampm';
}

String fmtDateTime(String? iso) {
  if (iso == null || iso.isEmpty) return 'Unavailable';
  final dt = DateTime.tryParse(iso)?.toLocal();
  if (dt == null) return 'Unavailable';
  final mo = dt.month.toString().padLeft(2, '0');
  final d = dt.day.toString().padLeft(2, '0');
  final h = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
  final m = dt.minute.toString().padLeft(2, '0');
  final ampm = dt.hour >= 12 ? 'PM' : 'AM';
  return '$d-$mo-${dt.year} $h:$m $ampm';
}

class DonutSegment {
  final String label;
  final int value;
  final Color color;
  const DonutSegment(this.label, this.value, this.color);
}

class DonutRingPainter extends CustomPainter {
  final List<DonutSegment> segments;
  final double strokeWidth;

  DonutRingPainter(this.segments, {this.strokeWidth = 13});

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (math.min(size.width, size.height) - strokeWidth) / 2;
    final bgPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..color = const Color(0xFFE2E8F0);
    canvas.drawCircle(center, radius, bgPaint);

    final total = segments.fold<int>(0, (acc, s) => acc + math.max(0, s.value));
    if (total <= 0) return;

    double start = -math.pi / 2;
    for (final seg in segments) {
      if (seg.value <= 0) continue;
      final sweep = (seg.value / total) * 2 * math.pi;
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = strokeWidth
        ..strokeCap = StrokeCap.butt
        ..color = seg.color;
      canvas.drawArc(Rect.fromCircle(center: center, radius: radius), start, sweep, false, paint);
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant DonutRingPainter oldDelegate) => true;
}

class NocDonutWidget extends StatelessWidget {
  final List<DonutSegment> segments;
  final String centerTitle;
  final String centerSub;

  const NocDonutWidget({
    super.key,
    required this.segments,
    required this.centerTitle,
    required this.centerSub,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 78,
      height: 78,
      child: Stack(
        alignment: Alignment.center,
        children: [
          CustomPaint(
            size: const Size(78, 78),
            painter: DonutRingPainter(segments, strokeWidth: 11),
          ),
          Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                centerTitle,
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
              ),
              Text(
                centerSub,
                style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w600, color: Color(0xFF64748B)),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class AvailabilityLinePainter extends CustomPainter {
  final List<double> values;
  final Color color;

  AvailabilityLinePainter(this.values, {this.color = NocPalette.brightBlue});

  @override
  void paint(Canvas canvas, Size size) {
    final gridPaint = Paint()
      ..color = const Color(0xFFE2E8F0)
      ..strokeWidth = 1;
    canvas.drawLine(Offset(0, 6), Offset(size.width, 6), gridPaint);
    canvas.drawLine(Offset(0, size.height / 2), Offset(size.width, size.height / 2), gridPaint);
    canvas.drawLine(Offset(0, size.height - 6), Offset(size.width, size.height - 6), gridPaint);

    if (values.isEmpty) return;

    final path = Path();
    final pts = <Offset>[];
    final plotH = size.height - 12;
    for (int i = 0; i < values.length; i++) {
      final x = values.length == 1 ? size.width / 2 : (i / (values.length - 1)) * (size.width - 12) + 6;
      final clamped = values[i].clamp(0.0, 100.0);
      final y = 6 + ((100.0 - clamped) / 100.0) * plotH;
      pts.add(Offset(x, y));
      if (i == 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }

    final linePaint = Paint()
      ..color = color
      ..strokeWidth = 2.2
      ..style = PaintingStyle.stroke;
    canvas.drawPath(path, linePaint);

    final dotPaint = Paint()..color = color;
    final borderPaint = Paint()
      ..color = Colors.white
      ..strokeWidth = 1.4
      ..style = PaintingStyle.stroke;
    for (final pt in pts) {
      canvas.drawCircle(pt, 3.2, dotPaint);
      canvas.drawCircle(pt, 3.2, borderPaint);
    }
  }

  @override
  bool shouldRepaint(covariant AvailabilityLinePainter oldDelegate) => true;
}

class OpticalMultiLinePainter extends CustomPainter {
  final List<Map<String, dynamic>> points;

  OpticalMultiLinePainter(this.points);

  @override
  void paint(Canvas canvas, Size size) {
    if (points.isEmpty) return;
    final nums = <double>[];
    for (final p in points) {
      for (final k in ['ontRxPowerDbm', 'ontTxPowerDbm', 'oltRxPowerDbm', 'oltTxPowerDbm']) {
        final v = p[k];
        if (v is num) nums.add(v.toDouble());
      }
    }
    final minV = nums.isEmpty ? -35.0 : nums.reduce(math.min) - 2;
    final maxV = nums.isEmpty ? 6.0 : nums.reduce(math.max) + 2;
    final span = math.max(4.0, maxV - minV);

    final gridPaint = Paint()
      ..color = const Color(0xFFE2E8F0)
      ..strokeWidth = 1;
    canvas.drawLine(Offset(0, 8), Offset(size.width, 8), gridPaint);
    canvas.drawLine(Offset(0, size.height / 2), Offset(size.width, size.height / 2), gridPaint);
    canvas.drawLine(Offset(0, size.height - 8), Offset(size.width, size.height - 8), gridPaint);

    const series = [
      ('ontRxPowerDbm', NocPalette.emerald),
      ('ontTxPowerDbm', NocPalette.brightBlue),
      ('oltRxPowerDbm', NocPalette.amber),
      ('oltTxPowerDbm', NocPalette.purple),
    ];

    for (final entry in series) {
      final path = Path();
      bool started = false;
      for (int i = 0; i < points.length; i++) {
        final raw = points[i][entry.$1];
        if (raw is num) {
          final x = points.length == 1 ? size.width / 2 : (i / (points.length - 1)) * (size.width - 12) + 6;
          final y = 8 + ((maxV - raw.toDouble()) / span) * (size.height - 16);
          if (!started) {
            path.moveTo(x, y);
            started = true;
          } else {
            path.lineTo(x, y);
          }
        } else {
          started = false;
        }
      }
      canvas.drawPath(
        path,
        Paint()
          ..color = entry.$2
          ..strokeWidth = 2.0
          ..style = PaintingStyle.stroke,
      );
    }
  }

  @override
  bool shouldRepaint(covariant OpticalMultiLinePainter oldDelegate) => true;
}

class NocSectionCard extends StatelessWidget {
  final String title;
  final IconData icon;
  final Widget? trailing;
  final Widget child;

  const NocSectionCard({
    super.key,
    required this.title,
    required this.icon,
    this.trailing,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: NocPalette.cardBorder),
        boxShadow: const [
          BoxShadow(color: Color(0x0D0B4EC9), blurRadius: 8, offset: Offset(0, 2)),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                colors: [Color(0xFF0A3E94), Color(0xFF1052BE)],
                begin: Alignment.centerLeft,
                end: Alignment.centerRight,
              ),
            ),
            child: Row(
              children: [
                Icon(icon, size: 15, color: const Color(0xFF93C5FD)),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700),
                  ),
                ),
                if (trailing != null) trailing!,
              ],
            ),
          ),
          Padding(padding: const EdgeInsets.all(10), child: child),
        ],
      ),
    );
  }
}

class OntStatusChip extends StatelessWidget {
  final String status;
  const OntStatusChip(this.status, {super.key});

  @override
  Widget build(BuildContext context) {
    final s = status.toLowerCase();
    final (bg, fg) = switch (s) {
      'online' || 'up' => (const Color(0xFFDCFCE7), const Color(0xFF15803D)),
      'los' => (const Color(0xFFFEF3C7), const Color(0xFFB45309)),
      'dying_gasp' => (const Color(0xFFF3E8FF), const Color(0xFF7E22CE)),
      _ => (const Color(0xFFFEE2E2), const Color(0xFFB91C1C)),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20)),
      child: Text(
        s.replaceAll('_', ' ').toUpperCase(),
        style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: fg),
      ),
    );
  }
}

class DistanceGreenBadge extends StatelessWidget {
  final dynamic meters;
  const DistanceGreenBadge(this.meters, {super.key});

  @override
  Widget build(BuildContext context) {
    final m = (meters is num) ? meters.toInt() : 0;
    if (m <= 0) {
      return const Text('Unavailable', style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)));
    }
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2.5),
      decoration: BoxDecoration(
        color: const Color(0xFFDCFCE7),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFF86EFAC)),
      ),
      child: Text(
        '$m m',
        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Color(0xFF15803D)),
      ),
    );
  }
}

class OpticalPowerChip extends StatelessWidget {
  final dynamic value;
  final String? bucket;
  const OpticalPowerChip(this.value, {this.bucket, super.key});

  @override
  Widget build(BuildContext context) {
    if (value is! num) {
      return const Text('Unavailable', style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)));
    }
    final v = value.toDouble();
    final (bg, fg) = (bucket == 'critical' || v < -27)
        ? (const Color(0xFFFEE2E2), const Color(0xFFB91C1C))
        : (bucket == 'warning' || v < -25)
            ? (const Color(0xFFFEF3C7), const Color(0xFFB45309))
            : (const Color(0xFFECFDF5), const Color(0xFF047857));
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2.5),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
      child: Text(
        '${v.toStringAsFixed(2)} dBm',
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: fg),
      ),
    );
  }
}
