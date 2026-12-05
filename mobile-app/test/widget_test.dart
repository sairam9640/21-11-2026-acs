import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:ai_isp_os_noc/main.dart';

void main() {
  testWidgets('AI ISP OS NOC app boots to Operator Login when unauthenticated', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const AiIspOsNocApp());
    await tester.pumpAndSettle();

    expect(find.text('AI ISP OS'), findsOneWidget);
    expect(find.text('Sign In to NOC'), findsOneWidget);
    expect(find.byType(TextField), findsWidgets);
  });
}
