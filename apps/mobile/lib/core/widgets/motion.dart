import 'package:material_ui/material_ui.dart';

/// True when the phone asks for less motion (Android "Remove animations", iOS "Reduce motion").
/// Movement, parallax, auto-advance, loops and shimmer are switched off then.
bool reduceMotionOf(BuildContext context) =>
    MediaQuery.maybeDisableAnimationsOf(context) ?? false;

/// Shared motion values.
abstract final class AppMotion {
  static const fast = Duration(milliseconds: 150);
  static const medium = Duration(milliseconds: 300);
  static const curve = Curves.easeOutCubic;
}
