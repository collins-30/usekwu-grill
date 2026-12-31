import 'package:animations/animations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/firebase/firebase_providers.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/empty_state.dart';
import '../../../core/widgets/motion.dart';
import '../../home/home_shell.dart';
import 'auth_screen.dart';
import 'splash_screen.dart';

/// Shows the sign-in screen or the app, depending on the Firebase session.
///
/// On a cold start the splash plays first, while Firebase checks the saved session. It lives
/// in this widget's state, so it never plays again after signing out (the gate stays put).
class AuthGate extends ConsumerStatefulWidget {
  const AuthGate({super.key});

  @override
  ConsumerState<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends ConsumerState<AuthGate> {
  var _splashDone = false;

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authStateChangesProvider);

    final Widget child;
    if (!_splashDone) {
      child = SplashScreen(
        key: const ValueKey('splash'),
        ready: !authState.isLoading,
        onFinished: () => setState(() => _splashDone = true),
      );
    } else {
      child = authState.when(
        // Only if the check takes longer than the splash (rare): a plain, calm screen.
        loading: () => const Scaffold(
          key: ValueKey('checking'),
          body: Center(child: CircularProgressIndicator()),
        ),
        error: (_, _) => Scaffold(
          key: const ValueKey('error'),
          body: EmptyState(
            icon: Icons.lock_outline,
            title: 'Could not check your sign-in status.',
            message: 'Check your connection and try again.',
            action: FilledButton(
              onPressed: () => ref.invalidate(authStateChangesProvider),
              child: const Text('Try again'),
            ),
          ),
        ),
        // Keyed by uid so a different account never sees the previous one's screens.
        data: (user) => user == null
            ? const AuthScreen(key: ValueKey('signed-out'))
            : HomeShell(key: ValueKey(user.uid)),
      );
    }

    // Fade through from the splash to sign in or Home, and between signed in and out.
    return PageTransitionSwitcher(
      duration: reduceMotionOf(context)
          ? Duration.zero
          : const Duration(milliseconds: 400),
      transitionBuilder: (child, primary, secondary) => FadeThroughTransition(
        animation: primary,
        secondaryAnimation: secondary,
        fillColor: AppColors.background,
        child: child,
      ),
      child: child,
    );
  }
}
