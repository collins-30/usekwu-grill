import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/pressable_scale.dart';
import '../application/cart_controller.dart';

/// "2 items · ₦7,000   View cart". Shown above the bottom bar on Home and Search while the cart
/// has something in it. It sits outside the scrolling content, so it never covers the last row.
class CartBar extends ConsumerWidget {
  const CartBar({super.key, required this.onOpen});

  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final count = ref.watch(cartCountProvider);
    final subtotal = formatNaira(ref.watch(cartSubtotalProvider));
    final theme = Theme.of(context);
    final items = count == 1 ? '1 item' : '$count items';

    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.sm,
        AppSpacing.md,
        AppSpacing.xs,
      ),
      child: PressableScale(
        child: Semantics(
          button: true,
          label: 'View cart, $items, $subtotal',
          excludeSemantics: true,
          child: Material(
            color: AppColors.deepGreen,
            borderRadius: AppRadius.controlAll,
            child: InkWell(
              borderRadius: AppRadius.controlAll,
              onTap: onOpen,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 56),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.md,
                    vertical: AppSpacing.sm,
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.shopping_bag, color: AppColors.lime),
                      const SizedBox(width: AppSpacing.sm + 4),
                      Expanded(
                        child: Text(
                          '$items · $subtotal',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.titleSmall?.copyWith(
                            color: Colors.white,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      Text(
                        'View cart',
                        style: theme.textTheme.titleSmall?.copyWith(
                          color: AppColors.cream,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(width: AppSpacing.xs),
                      const Icon(
                        Icons.arrow_forward_rounded,
                        color: AppColors.cream,
                        size: 20,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
