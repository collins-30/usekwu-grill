import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';

import '../theme/app_tokens.dart';
import 'motion.dart';

/// Product photo, or a tidy branded placeholder when there is none or it fails to load (never
/// a picture of another dish). Photos are cached on the phone and decoded at the size they are
/// shown, to save memory.
class ProductImage extends StatelessWidget {
  /// A square photo of [size].
  const ProductImage({
    super.key,
    required this.url,
    required this.size,
    this.borderRadius,
  });

  /// A photo that fills the space its parent gives it (e.g. inside an AspectRatio).
  const ProductImage.fill({super.key, required this.url, this.borderRadius})
    : size = null;

  final String? url;
  final double? size;

  /// Defaults to 14 for the square version and none for [ProductImage.fill].
  final BorderRadius? borderRadius;

  @override
  Widget build(BuildContext context) {
    final radius =
        borderRadius ??
        (size == null ? BorderRadius.zero : AppRadius.controlAll);
    final image = LayoutBuilder(
      builder: (context, constraints) {
        final width = size ?? constraints.maxWidth;
        final height = size ?? constraints.maxHeight;
        final placeholder = _Placeholder(
          iconSize: (width.isFinite ? width : 96) * 0.3,
        );
        if (url == null || url!.isEmpty) return placeholder;
        final dpr = MediaQuery.devicePixelRatioOf(context);
        return CachedNetworkImage(
          imageUrl: url!,
          width: width.isFinite ? width : null,
          height: height.isFinite ? height : null,
          fit: BoxFit.cover,
          memCacheWidth: width.isFinite ? (width * dpr).round() : null,
          fadeInDuration: reduceMotionOf(context)
              ? Duration.zero
              : const Duration(milliseconds: 200),
          placeholder: (_, _) => const ColoredBox(color: AppColors.skeleton),
          errorWidget: (_, _, _) => placeholder,
        );
      },
    );
    final sized = size == null
        ? image
        : SizedBox.square(dimension: size, child: image);
    return ClipRRect(borderRadius: radius, child: sized);
  }
}

class _Placeholder extends StatelessWidget {
  const _Placeholder({required this.iconSize});

  final double iconSize;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppColors.greenTint, AppColors.background],
        ),
      ),
      child: Center(
        child: Icon(
          Icons.restaurant_menu,
          size: iconSize.clamp(20, 56),
          color: AppColors.lightGreen.withValues(alpha: 0.55),
        ),
      ),
    );
  }
}
