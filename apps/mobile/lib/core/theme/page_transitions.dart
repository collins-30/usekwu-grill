import 'package:animations/animations.dart';
import 'package:material_ui/material_ui.dart';

import 'app_tokens.dart';

/// Page transitions from the `animations` package: pages slide and fade along a shared axis.
/// No movement at all when the phone asks for less motion.
///
/// Used on Android. iOS keeps its native transition, so the edge swipe to go back still works.
class AppPageTransitionsBuilder extends PageTransitionsBuilder {
  const AppPageTransitionsBuilder();

  static const _sharedAxis = SharedAxisPageTransitionsBuilder(
    transitionType: SharedAxisTransitionType.horizontal,
    fillColor: AppColors.background,
  );

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) return child;
    return _sharedAxis.buildTransitions(
      route,
      context,
      animation,
      secondaryAnimation,
      child,
    );
  }
}
