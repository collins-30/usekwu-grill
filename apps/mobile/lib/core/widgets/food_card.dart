import 'package:material_ui/material_ui.dart';

import '../theme/app_tokens.dart';
import 'motion.dart';
import 'pressable_scale.dart';
import 'product_image.dart';

/// A dish in the menu grid: photo, name, price label and a lime "+" button. Give it a fixed
/// height (the grid does): the price row sits at the bottom.
///
/// It knows nothing about the cart: the screen decides what [onAdd] does (add straight away
/// for a single-size dish, or open the product page to choose a size).
class FoodCard extends StatelessWidget {
  const FoodCard({
    super.key,
    required this.name,
    required this.priceLabel,
    required this.imageUrl,
    required this.onTap,
    this.onAdd,
    this.addTooltip,
    this.heroTag,
    this.addButtonKey,
  });

  final String name;

  /// e.g. "₦3,500" or "from ₦3,500".
  final String priceLabel;
  final String? imageUrl;
  final VoidCallback onTap;

  /// The "+" button; hidden when null.
  final VoidCallback? onAdd;
  final String? addTooltip;

  /// Shared-element tag for the photo; no Hero when null.
  final Object? heroTag;

  /// Put on the "+" button, so the screen can find where it is (for the fly-to-cart effect).
  final Key? addButtonKey;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget photo = ProductImage.fill(url: imageUrl);
    if (heroTag != null) photo = Hero(tag: heroTag!, child: photo);

    return PressableScale(
      child: Container(
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: AppRadius.cardAll,
          boxShadow: AppShadows.card,
        ),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            borderRadius: AppRadius.cardAll,
            onTap: onTap,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ClipRRect(
                  borderRadius: const BorderRadius.vertical(
                    top: Radius.circular(AppRadius.card),
                  ),
                  child: AspectRatio(aspectRatio: 4 / 3, child: photo),
                ),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(12, 10, 8, 8),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const Spacer(),
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                priceLabel,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: theme.textTheme.titleSmall?.copyWith(
                                  color: AppColors.lightGreen,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            if (onAdd != null)
                              AddButton(
                                key: addButtonKey,
                                onPressed: onAdd!,
                                tooltip: addTooltip ?? 'Add $name',
                              ),
                          ],
                        ),
                      ],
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

/// The round lime "+" (deep green icon: lime is too light for white). 48px tap target.
/// It pops (1 -> 1.2 -> 1) when tapped.
class AddButton extends StatefulWidget {
  const AddButton({super.key, required this.onPressed, required this.tooltip});

  final VoidCallback onPressed;
  final String tooltip;

  @override
  State<AddButton> createState() => _AddButtonState();
}

class _AddButtonState extends State<AddButton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _pop = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 260),
  );

  late final Animation<double> _scale = TweenSequence<double>([
    TweenSequenceItem(
      tween: Tween(
        begin: 1.0,
        end: 1.2,
      ).chain(CurveTween(curve: Curves.easeOut)),
      weight: 40,
    ),
    TweenSequenceItem(
      tween: Tween(
        begin: 1.2,
        end: 1.0,
      ).chain(CurveTween(curve: Curves.easeIn)),
      weight: 60,
    ),
  ]).animate(_pop);

  @override
  void dispose() {
    _pop.dispose();
    super.dispose();
  }

  void _pressed() {
    if (!reduceMotionOf(context)) _pop.forward(from: 0);
    widget.onPressed();
  }

  @override
  Widget build(BuildContext context) {
    return ScaleTransition(
      scale: _scale,
      child: IconButton(
        tooltip: widget.tooltip,
        onPressed: _pressed,
        style: IconButton.styleFrom(
          backgroundColor: AppColors.lime,
          foregroundColor: AppColors.deepGreen,
          fixedSize: const Size.square(40),
          minimumSize: const Size.square(40),
          tapTargetSize: MaterialTapTargetSize.padded,
        ),
        icon: const Icon(Icons.add, size: 22),
      ),
    );
  }
}
