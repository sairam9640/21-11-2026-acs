import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:ai_isp_os_noc/main.dart';
import 'package:ai_isp_os_noc/services/noc_api.dart';
import 'package:ai_isp_os_noc/screens/tabs/home_dashboard_tab.dart';
import 'package:ai_isp_os_noc/screens/broadband_detail_screen.dart';

void main() {
  testWidgets('AI ISP OS NOC app boots to Operator Login when unauthenticated', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const AiIspOsNocApp());
    await tester.pumpAndSettle();

    expect(find.text('AI ISP OS'), findsOneWidget);
    expect(find.text('Sign In to NOC'), findsOneWidget);
    expect(find.byType(TextField), findsWidgets);
  });

  testWidgets('Home Quick Actions displays Broadband Details and navigates to BROADBAND DETAIL search interface', (WidgetTester tester) async {
    final api = NocApi();
    final ctrl = TextEditingController();
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: HomeDashboardTab(
            api: api,
            dashData: const <String, dynamic>{'kpis': <String, dynamic>{}},
            featuredOnt: null,
            alerts: const [],
            searchCtrl: ctrl,
            lastUpdated: DateTime.now(),
            loading: false,
            onRefresh: () {},
            onSearch: () {},
            onNavigate: (_, {networkSubTab, ontStatus, ontSignal}) {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Quick Actions'), findsOneWidget);
    expect(find.text('Broadband Details'), findsOneWidget);

    await tester.tap(find.text('Broadband Details'));
    await tester.pumpAndSettle();

    expect(find.byType(BroadbandDetailScreen), findsOneWidget);
    expect(find.text('BROADBAND DETAIL'), findsOneWidget);
    expect(find.text('Please Enter Registered Telephone / Mobile Number'), findsOneWidget);
    expect(find.text('Submit'), findsOneWidget);
    expect(find.text('CUSTOMER GENERAL INFORMATION'), findsNothing);
    ctrl.dispose();
  });
}
