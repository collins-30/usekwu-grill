import 'package:material_ui/material_ui.dart';

import '../../../core/config/brand.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/brand_logo.dart';
import '../../../core/widgets/motion.dart';

/// Shown once per cold start while Firebase checks the saved session: the rider slides in
/// with a slight bounce, then the logo and tagline fade and grow in (0.9 to 1.0).
///
/// The whole animation takes 1.2s (under the 1.5s limit). [onFinished] is called once it has
/// played AND [ready] is true (the session check is done), so it never holds people up longer
/// than the check itself takes. With reduce motion on, everything is shown still straight away.
class SplashScreen extends StatefulWidget {
  const SplashScreen({
    super.key,
    required this.ready,
    required this.onFinished,
  });

  final bool ready;
  final VoidCallback onFinished;

  static const duration = Duration(milliseconds: 1200);

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: SplashScreen.duration,
  );
  var _played = false;
  var _finished = false;

  late final _riderSlide = Tween(begin: const Offset(-1.4, 0), end: Offset.zero)
      .animate(
        CurvedAnimation(
          parent: _controller,
          curve: const Interval(0, 0.55, curve: Curves.easeOutBack),
        ),
      );
  late final _riderFade = CurvedAnimation(
    parent: _controller,
    curve: const Interval(0, 0.2),
  );
  late final _brand = CurvedAnimation(
    parent: _controller,
    curve: const Interval(0.45, 0.9, curve: Curves.easeOutCubic),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_played || _controller.isAnimating) return;
    if (reduceMotionOf(context)) {
      _controller.value = 1;
      _played = true;
      _maybeFinish();
    } else {
      _controller.forward().whenComplete(() {
        _played = true;
        _maybeFinish();
      });
    }
  }

  @override
  void didUpdateWidget(SplashScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    _maybeFinish();
  }

  void _maybeFinish() {
    if (_finished || !_played || !widget.ready || !mounted) return;
    _finished = true;
    // After this frame: the parent swaps us out with setState.
    WidgetsBinding.instance.addPostFrameCallback((_) => widget.onFinished());
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final width = MediaQuery.sizeOf(context).width;
    final riderWidth = (width * 0.7).clamp(180.0, 320.0);
    final dpr = MediaQuery.devicePixelRatioOf(context);

    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            // The rider slides in from beyond the screen edge: don't clip it at the padding.
            clipBehavior: Clip.none,
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                FadeTransition(
                  opacity: _brand,
                  child: ScaleTransition(
                    scale: Tween(begin: 0.9, end: 1.0).animate(_brand),
                    child: Column(
                      children: [
                        const BrandLogo(size: 128),
                        const SizedBox(height: AppSpacing.md),
                        Text(
                          Brand.tagline,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.titleMedium?.copyWith(
                            color: AppColors.lightGreen,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.xl),
                FadeTransition(
                  opacity: _riderFade,
                  child: SlideTransition(
                    position: _riderSlide,
                    child: Image.asset(
                      'assets/images/rider.png',
                      width: riderWidth,
                      cacheWidth: (riderWidth * dpr).round(),
                      excludeFromSemantics: true,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
