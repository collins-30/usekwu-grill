import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'core/storage/preferences.dart';
import 'firebase_options.dart';

/// Customer app entry point. The rider app will get its own entry point
/// (e.g. lib/main_rider.dart) and reuse `core/`.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
  final preferences = await SharedPreferences.getInstance();
  runApp(
    ProviderScope(
      retry: _noAutomaticRetry,
      overrides: [sharedPreferencesProvider.overrideWithValue(preferences)],
      child: const UsekwuApp(),
    ),
  );
}

/// Show errors straight away with a "Try again" button instead of Riverpod's
/// default silent retries.
Duration? _noAutomaticRetry(int retryCount, Object error) => null;
