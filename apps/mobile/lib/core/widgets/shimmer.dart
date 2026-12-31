import 'package:material_ui/material_ui.dart';

import '../theme/app_tokens.dart';
import 'motion.dart';

/// Loading skeleton: a soft light band sweeps across the grey [ShimmerBox]es inside [child].
/// One animation per Shimmer, so wrap a whole group of boxes rather than each one.
///
/// It stops when its tab or page is hidden (TickerMode) and stays still when the phone asks
/// for less motion.
class Shimmer extends StatefulWidget {
  const Shimmer({super.key, required this.child});

  final Widget child;

  @override
  State<Shimmer> createState() => _ShimmerState();
}

class _ShimmerState extends State<Shimmer> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1300),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (reduceMotionOf(context)) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (reduceMotionOf(context)) return widget.child;
    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: _controller,
        child: widget.child,
        builder: (context, child) {
          final t = _controller.value;
          return ShaderMask(
            blendMode: BlendMode.srcATop,
            shaderCallback: (bounds) => LinearGradient(
              begin: Alignment.centerLeft,
              end: Alignment.centerRight,
              colors: const [
                AppColors.skeleton,
                AppColors.skeletonHighlight,
                AppColors.skeleton,
              ],
              stops: const [0.35, 0.5, 0.65],
              transform: _SlideGradient(t),
            ).createShader(bounds),
            child: child,
          );
        },
      ),
    );
  }
}

class _SlideGradient extends GradientTransform {
  const _SlideGradient(this.t);

  final double t;

  @override
  Matrix4? transform(Rect bounds, {TextDirection? textDirection}) =>
      Matrix4.translationValues(bounds.width * (t * 2 - 1), 0, 0);
}

/// A grey placeholder block, used inside a [Shimmer].
class ShimmerBox extends StatelessWidget {
  const ShimmerBox({super.key, this.width, this.height = 14, this.radius = 8});

  final double? width;
  final double height;
  final double radius;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: AppColors.skeleton,
        borderRadius: BorderRadius.circular(radius),
      ),
    );
  }
}

/// A skeleton shaped like a [FoodCard], shown while the menu loads. Give it a fixed height.
class ShimmerCard extends StatelessWidget {
  const ShimmerCard({super.key});

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: Container(
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: AppRadius.cardAll,
          boxShadow: AppShadows.card,
        ),
        clipBehavior: Clip.antiAlias,
        child: const Shimmer(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Takes whatever height the grid cell leaves, so it fits any card size.
              Expanded(child: ShimmerBox(radius: 0)),
              Padding(
                padding: EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ShimmerBox(width: 110),
                    SizedBox(height: 8),
                    ShimmerBox(width: 70),
                    SizedBox(height: 12),
                    Row(
                      children: [
                        ShimmerBox(width: 64, height: 16),
                        Spacer(),
                        ShimmerBox(width: 40, height: 40, radius: 20),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A skeleton shaped like a white card with an icon square and two lines of text (an address,
/// a profile row, a price line). Screen readers hear "Loading" once, from [ShimmerList].
class ShimmerRow extends StatelessWidget {
  const ShimmerRow({super.key, this.leading = true, this.trailing = false});

  final bool leading;
  final bool trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        if (leading) ...[
          const ShimmerBox(width: 44, height: 44, radius: 12),
          const SizedBox(width: 12),
        ],
        const Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              FractionallySizedBox(widthFactor: 0.55, child: ShimmerBox()),
              SizedBox(height: 8),
              FractionallySizedBox(
                widthFactor: 0.85,
                child: ShimmerBox(height: 12),
              ),
            ],
          ),
        ),
        if (trailing) ...[
          const SizedBox(width: 12),
          const ShimmerBox(width: 56),
        ],
      ],
    );
  }
}

/// [count] skeleton cards in a column. Use it instead of a spinner while
/// a list or a form loads.
class ShimmerList extends StatelessWidget {
  const ShimmerList({
    super.key,
    this.count = 3,
    this.padding = const EdgeInsets.all(AppSpacing.screen),
    this.leading = true,
  });

  final int count;
  final EdgeInsetsGeometry padding;
  final bool leading;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Loading',
      child: ExcludeSemantics(
        child: SingleChildScrollView(
          physics: const NeverScrollableScrollPhysics(),
          padding: padding,
          child: Column(
            children: [
              for (var i = 0; i < count; i++)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(AppSpacing.md),
                  decoration: BoxDecoration(
                    color: AppColors.card,
                    borderRadius: AppRadius.cardAll,
                    boxShadow: AppShadows.card,
                  ),
                  // The sweep only paints the grey boxes; inside the white card so the card
                  // itself stays white.
                  child: Shimmer(child: ShimmerRow(leading: leading)),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
