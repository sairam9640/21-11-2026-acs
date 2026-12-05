import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'noc_api.dart';

class AppUpdater {
  static const MethodChannel _channel = MethodChannel('com.aiispos.ai_isp_os_noc/updater');
  static const String fallbackVersionName = '1.0.2';
  static const int fallbackVersionCode = 3;

  static Future<Map<String, dynamic>> getInstalledVersion() async {
    try {
      final res = await _channel.invokeMapMethod<String, dynamic>('getAppVersion');
      if (res != null && res['versionCode'] != null) {
        return {
          'versionName': (res['versionName'] ?? fallbackVersionName).toString(),
          'versionCode': (res['versionCode'] as num).toInt(),
        };
      }
    } catch (_) {
      // Fallback when running in widget tests or non-Android host
    }
    return {'versionName': fallbackVersionName, 'versionCode': fallbackVersionCode};
  }

  static Future<Map<String, dynamic>?> checkForUpdate(NocApi api) async {
    final installed = await getInstalledVersion();
    final remote = await api.getMobileVersion();
    if (remote['success'] != true) return null;

    final remoteCode = (remote['versionCode'] is num) ? (remote['versionCode'] as num).toInt() : 0;
    final localCode = (installed['versionCode'] as num).toInt();
    final apkAvailable = remote['apkAvailable'] == true;
    final downloadUrl = (remote['downloadUrl'] ?? '').toString();

    if (apkAvailable && downloadUrl.isNotEmpty && remoteCode > localCode) {
      return {
        'installedVersionName': installed['versionName'],
        'installedVersionCode': localCode,
        'versionName': (remote['versionName'] ?? '').toString(),
        'versionCode': remoteCode,
        'downloadUrl': downloadUrl,
        'releaseNotes': (remote['releaseNotes'] ?? '').toString(),
        'sizeBytes': remote['sizeBytes'],
      };
    }
    return null;
  }

  static Future<void> downloadAndInstall(
    BuildContext context,
    NocApi api,
    Map<String, dynamic> updateInfo,
  ) async {
    final rawUrl = (updateInfo['downloadUrl'] ?? '').toString();
    if (rawUrl.isEmpty) return;

    final base = api.cleanBaseUrl;
    final fullUrl = rawUrl.startsWith('http://') || rawUrl.startsWith('https://')
        ? rawUrl
        : '$base${rawUrl.startsWith('/') ? '' : '/'}$rawUrl';

    final progressNotifier = ValueNotifier<double>(0.0);
    final statusNotifier = ValueNotifier<String>('Downloading v${updateInfo['versionName']}...');
    var cancelled = false;

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: Text('Updating to v${updateInfo['versionName']}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        content: ValueListenableBuilder<double>(
          valueListenable: progressNotifier,
          builder: (_, pct, __) => ValueListenableBuilder<String>(
            valueListenable: statusNotifier,
            builder: (_, statusText, __) => Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(statusText, style: const TextStyle(fontSize: 12.5)),
                const SizedBox(height: 12),
                LinearProgressIndicator(value: pct > 0 ? pct : null),
                const SizedBox(height: 6),
                Text(
                  pct > 0 ? '${(pct * 100).toStringAsFixed(0)}%' : 'Connecting...',
                  style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Color(0xFF1E4C8A)),
                ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () {
              cancelled = true;
              Navigator.of(ctx).pop();
            },
            child: const Text('Cancel'),
          ),
        ],
      ),
    );

    final client = http.Client();
    try {
      final req = http.Request('GET', Uri.parse(fullUrl));
      final streamed = await client.send(req).timeout(const Duration(seconds: 30));
      if (streamed.statusCode != 200) {
        throw Exception('HTTP ${streamed.statusCode}');
      }

      final total = streamed.contentLength ?? (updateInfo['sizeBytes'] is num ? (updateInfo['sizeBytes'] as num).toInt() : 0);
      final outFile = File('${Directory.systemTemp.path}/ai_isp_os_update.apk');
      final sink = outFile.openWrite();
      var received = 0;

      await for (final chunk in streamed.stream) {
        if (cancelled) {
          await sink.close();
          return;
        }
        sink.add(chunk);
        received += chunk.length;
        if (total > 0) {
          progressNotifier.value = (received / total).clamp(0.0, 1.0);
        }
      }
      await sink.flush();
      await sink.close();

      if (cancelled) return;
      statusNotifier.value = 'Launching Android installer...';

      final installStatus = await _channel.invokeMethod<String>('installApk', {'filePath': outFile.path});
      if (!context.mounted) return;
      Navigator.of(context, rootNavigator: true).pop();

      if (installStatus == 'PERMISSION_REQUIRED') {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            duration: Duration(seconds: 6),
            content: Text('Allow "Install unknown apps" for AI ISP OS in Settings, then tap Update again.'),
          ),
        );
      }
    } catch (e) {
      if (!cancelled && context.mounted) {
        Navigator.of(context, rootNavigator: true).pop();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Update download failed: $e')),
        );
      }
    } finally {
      client.close();
      progressNotifier.dispose();
      statusNotifier.dispose();
    }
  }
}
