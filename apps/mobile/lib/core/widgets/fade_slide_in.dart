import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'motion.dart';

/// Fades its child in while it rises a few pixels: 300ms, easeOutCubic, each item 40ms after
/// the one before. Only the first [maxStaggered] items animate; later ones simply appear.
///
/// It plays once, when first built with [animate] true. Screens pass `animate: false` after
/// their first load, so refreshing, rebuilding or switching tabs never replays it.
class FadeSlideIn extends StatefulWidget {
  const FadeSlideIn({
    super.key,
    required this.child,
    this.index = 0,
    this.animate = true,
  });

  final Widget child;

  /// Position in the list, for the stagger.
  final int index;
  final bool animate;

  static const maxStaggered = 8;
  static const step = Duration(milliseconds: 40);

  @override
  State<FadeSlideIn> createState() => _FadeSlideInState();
}

class _FadeSlideInState extends State<FadeSlideIn>
    with SingleTickerProviderStateMixin {
  AnimationController? _controller;
  Timer? _delay;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final play =
        widget.animate &&
        widget.index < FadeSlideIn.maxStaggered &&
        !reduceMotionOf(context);
    if (_controller != null || !play) return;
    final controller = AnimationController(
      vsync: this,
      duration: AppMotion.medium,
    );
    _controller = controller;
    _delay = Timer(FadeSlideIn.step * widget.index, () {
      if (mounted) controller.forward();
    });
  }

  @override
  void dispose() {
    _delay?.cancel();
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    if (controller == null) return widget.child;
    final curved = CurvedAnimation(parent: controller, curve: AppMotion.curve);
    return FadeTransition(
      opacity: curved,
      child: SlideTransition(
        position: Tween(
          begin: const Offset(0, 0.06),
          end: Offset.zero,
        ).animate(curved),
        child: widget.child,
      ),
    );
  }
}
