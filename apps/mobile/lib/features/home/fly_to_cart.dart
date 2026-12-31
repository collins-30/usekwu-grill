import 'package:material_ui/material_ui.dart';

import '../../core/theme/app_tokens.dart';
import '../../core/widgets/motion.dart';
import '../../core/widgets/product_image.dart';

/// Tells the cards below it where the Cart tab's icon is, so a dish can fly to it.
/// HomeShell puts it around the tabs; outside the shell (and in tests) nothing flies.
class CartTarget extends InheritedWidget {
  const CartTarget({super.key, required this.iconKey, required super.child});

  final GlobalKey iconKey;

  static GlobalKey? maybeOf(BuildContext context) =>
      context.getInheritedWidgetOfExactType<CartTarget>()?.iconKey;

  @override
  bool updateShouldNotify(CartTarget oldWidget) => iconKey != oldWidget.iconKey;
}

/// A small photo of the dish flies in an arc from [from] (the "+" button) to the Cart tab.
/// Nothing happens when the phone asks for less motion or the bar isn't on screen.
void flyToCart(BuildContext from, {String? imageUrl}) {
  if (reduceMotionOf(from)) return;
  final fromBox = from.findRenderObject();
  final toBox = CartTarget.maybeOf(from)?.currentContext?.findRenderObject();
  final overlay = Overlay.maybeOf(from, rootOverlay: true);
  if (fromBox is! RenderBox ||
      toBox is! RenderBox ||
      !fromBox.attached ||
      !toBox.attached ||
      overlay == null) {
    return;
  }
  final start = fromBox.localToGlobal(fromBox.size.center(Offset.zero));
  final end = toBox.localToGlobal(toBox.size.center(Offset.zero));

  late final OverlayEntry entry;
  entry = OverlayEntry(
    builder: (_) => _Flyer(
      start: start,
      end: end,
      imageUrl: imageUrl,
      onDone: () => entry.remove(),
    ),
  );
  overlay.insert(entry);
}

class _Flyer extends StatefulWidget {
  const _Flyer({
    required this.start,
    required this.end,
    required this.imageUrl,
    required this.onDone,
  });

  final Offset start;
  final Offset end;
  final String? imageUrl;
  final VoidCallback onDone;

  @override
  State<_Flyer> createState() => _FlyerState();
}

class _FlyerState extends State<_Flyer> with SingleTickerProviderStateMixin {
  static const _size = 40.0;

  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 650),
  )..forward().whenComplete(widget.onDone);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final start = widget.start;
    final end = widget.end;
    // The arc's peak: above the higher of the two points.
    final control = Offset(
      (start.dx + end.dx) / 2,
      (start.dy < end.dy ? start.dy : end.dy) - 120,
    );
    return IgnorePointer(
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, child) {
          final t = Curves.easeInOutCubic.transform(_controller.value);
          final u = 1 - t;
          final point = start * (u * u) + control * (2 * u * t) + end * (t * t);
          final scale = 1 - 0.55 * t;
          final opacity = _controller.value < 0.85
              ? 1.0
              : (1 - (_controller.value - 0.85) / 0.15).clamp(0.0, 1.0);
          return Stack(
            children: [
              Positioned(
                left: point.dx - _size / 2,
                top: point.dy - _size / 2,
                child: Opacity(
                  opacity: opacity,
                  child: Transform.scale(scale: scale, child: child),
                ),
              ),
            ],
          );
        },
        child: Container(
          width: _size,
          height: _size,
          padding: const EdgeInsets.all(2),
          decoration: const BoxDecoration(
            color: AppColors.lime,
            shape: BoxShape.circle,
            boxShadow: AppShadows.card,
          ),
          child: ClipOval(
            child: ProductImage(
              url: widget.imageUrl,
              size: _size - 4,
              borderRadius: BorderRadius.circular(_size),
            ),
          ),
        ),
      ),
    );
  }
}
