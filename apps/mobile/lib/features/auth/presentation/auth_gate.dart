import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/firebase/firebase_providers.dart';
import '../../home/home_shell.dart';
import 'auth_screen.dart';

/// Shows the sign-in screen or the app, depending on the Firebase session.
class AuthGate extends ConsumerWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authStateChangesProvider);
    return authState.when(
      loading: () =>
          const Scaffold(body: Center(child: CircularProgressIndicator())),
      error: (error, _) => Scaffold(
        body: Center(
          child: Text('Could not check your sign-in status.\n$error'),
        ),
      ),
      // Keyed by uid so a different account never sees the previous one's screens.
      data: (user) => user == null
          ? const AuthScreen()
          : HomeShell(key: ValueKey(user.uid)),
    );
  }
}
