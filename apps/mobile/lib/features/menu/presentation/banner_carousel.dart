import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/motion.dart';
import '../../../core/widgets/pressable_scale.dart';
import '../../../core/widgets/product_image.dart';
import '../domain/menu.dart';
import 'product_card.dart';

/// Real products that have a photo, as large swipeable banners with name and price.
/// Hidden by the caller when fewer than 2 products have photos.
///
/// Moves on every 4 seconds, but not while a finger is on it, not while its tab or page is
/// hidden (TickerMode), and never when the phone asks for less motion.
class BannerCarousel extends StatefulWidget {
  const BannerCarousel({super.key, required this.products});

  final List<MenuProduct> products;

  static const interval = Duration(seconds: 4);

  /// At most this many banners, in menu order.
  static const maxBanners = 6;

  /// Products the carousel would show: the first ones in the menu that have a photo.
  static List<MenuProduct> productsWithPhotos(Menu menu) => [
    for (final category in menu.categories)
      for (final product in category.products)
        if (product.imageUrl != null && product.imageUrl!.isNotEmpty) product,
  ].take(maxBanners).toList(growable: false);

  @override
  State<BannerCarousel> createState() => _BannerCarouselState();
}

class _BannerCarouselState extends State<BannerCarousel> {
  final _controller = PageController(viewportFraction: 0.88);
  Timer? _timer;
  var _page = 0;
  var _dragging = false;

  bool get _canAutoAdvance =>
      TickerMode.valuesOf(context).enabled && !reduceMotionOf(context);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _restartTimer();
  }

  @override
  void didUpdateWidget(BannerCarousel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_page >= widget.products.length) _page = 0;
  }

  void _restartTimer() {
    _timer?.cancel();
    _timer = null;
    if (!_canAutoAdvance) return;
    _timer = Timer.periodic(BannerCarousel.interval, (_) {
      if (!mounted || _dragging || !_controller.hasClients) return;
      final next = (_page + 1) % widget.products.length;
      _controller.animateToPage(
        next,
        duration: const Duration(milliseconds: 500),
        curve: AppMotion.curve,
      );
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  bool _onScroll(ScrollNotification notification) {
    if (notification is ScrollStartNotification &&
        notification.dragDetails != null) {
      _dragging = true;
    } else if (notification is ScrollEndNotification && _dragging) {
      _dragging = false;
      _restartTimer(); // a full interval after the person lets go
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final products = widget.products;
    final reduce = reduceMotionOf(context);
    final width = MediaQuery.sizeOf(context).width;
    final height = (width * 0.88 * 9 / 16).clamp(150.0, 260.0);

    return Column(
      children: [
        RepaintBoundary(
          child: SizedBox(
            height: height,
            child: NotificationListener<ScrollNotification>(
              onNotification: _onScroll,
              child: PageView.builder(
                controller: _controller,
                itemCount: products.length,
                onPageChanged: (page) => setState(() => _page = page),
                itemBuilder: (context, index) => AnimatedBuilder(
                  animation: _controller,
                  builder: (context, child) {
                    // Parallax: the photo drifts a little slower than the card.
                    var offset = 0.0;
                    if (!reduce &&
                        _controller.hasClients &&
                        _controller.position.haveDimensions) {
                      offset = (_controller.page! - index).clamp(-1.0, 1.0);
                    }
                    return _Banner(product: products[index], parallax: offset);
                  },
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.sm + 4),
        _Dots(count: products.length, current: _page),
      ],
    );
  }
}

class _Banner extends StatelessWidget {
  const _Banner({required this.product, required this.parallax});

  final MenuProduct product;

  /// -1..1: how far this page is from the centre.
  final double parallax;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final heroTag = 'banner-${product.id}';
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6),
      child: PressableScale(
        child: Semantics(
          button: true,
          label: '${product.name}, ${priceLabel(product)}',
          excludeSemantics: true,
          child: ClipRRect(
            borderRadius: AppRadius.cardAll,
            child: Material(
              color: AppColors.greenTint,
              child: InkWell(
                onTap: () => openProduct(context, product, heroTag: heroTag),
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    Transform.translate(
                      offset: Offset(parallax * -40, 0),
                      child: Transform.scale(
                        scale: 1.15,
                        child: Hero(
                          tag: heroTag,
                          child: ProductImage.fill(url: product.imageUrl),
                        ),
                      ),
                    ),
                    // Darken the bottom so the text is readable on any photo.
                    const DecoratedBox(
                      decoration: BoxDecoration(
                        gradient: AppGradients.photoScrim,
                      ),
                    ),
                    Positioned(
                      left: AppSpacing.md,
                      right: AppSpacing.md,
                      bottom: AppSpacing.md,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            product.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.titleLarge?.copyWith(
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            priceLabel(product),
                            style: theme.textTheme.titleSmall?.copyWith(
                              color: AppColors.lime,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Dots extends StatelessWidget {
  const _Dots({required this.count, required this.current});

  final int count;
  final int current;

  @override
  Widget build(BuildContext context) {
    final reduce = reduceMotionOf(context);
    return ExcludeSemantics(
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          for (var i = 0; i < count; i++)
            AnimatedContainer(
              duration: reduce ? Duration.zero : AppMotion.fast,
              margin: const EdgeInsets.symmetric(horizontal: 3),
              width: i == current ? 20 : 6,
              height: 6,
              decoration: BoxDecoration(
                color: i == current ? AppColors.lightGreen : AppColors.border,
                borderRadius: BorderRadius.circular(3),
              ),
            ),
        ],
      ),
    );
  }
}
