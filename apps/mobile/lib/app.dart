import 'package:material_ui/material_ui.dart';

import 'features/auth/presentation/auth_gate.dart';

/// Brand orange, matching the admin dashboard.
const _brand = Color(0xFFEA580C);

class UsekwuApp extends StatelessWidget {
  const UsekwuApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Usekwu Grill',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(colorSchemeSeed: _brand, useMaterial3: true),
      darkTheme: ThemeData(
        colorSchemeSeed: _brand,
        brightness: Brightness.dark,
        useMaterial3: true,
      ),
      home: const AuthGate(),
    );
  }
}
