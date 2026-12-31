import 'package:material_ui/material_ui.dart';

import 'core/config/brand.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/presentation/auth_gate.dart';

class UsekwuApp extends StatelessWidget {
  const UsekwuApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: Brand.name,
      debugShowCheckedModeBanner: false,
      // Light theme only, whatever the phone's dark mode setting.
      theme: buildAppTheme(),
      themeMode: ThemeMode.light,
      home: const AuthGate(),
    );
  }
}
