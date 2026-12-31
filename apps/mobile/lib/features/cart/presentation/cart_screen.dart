import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/empty_state.dart';
import '../../../core/widgets/pressable_scale.dart';
import '../../../core/widgets/product_image.dart';
import '../../../core/widgets/quantity_stepper.dart';
import '../../checkout/presentation/checkout_screen.dart';
import '../../home/home_tab.dart';
import '../../menu/data/menu_repository.dart';
import '../application/cart_controller.dart';
import '../application/cart_problems.dart';
import '../domain/cart_item.dart';

/// The Cart tab.
class CartScreen extends ConsumerWidget {
  const CartScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final items = ref.watch(cartProvider);
    final problems = ref.watch(cartProblemsProvider);
    final subtotal = ref.watch(cartSubtotalProvider);
    final theme = Theme.of(context);

    // Photos come from the menu by product id (the saved cart itself is unchanged).
    // Before the menu has loaded, or if it can't, the lines show the placeholder.
    final menu = ref.watch(menuProvider).value;
    final photos = <String, String?>{
      if (menu != null)
        for (final category in menu.categories)
          for (final product in category.products) product.id: product.imageUrl,
    };

    return Scaffold(
      appBar: AppBar(title: const Text('Your cart')),
      body: items.isEmpty
          ? EmptyState(
              icon: Icons.shopping_bag_outlined,
              title: 'Your cart is empty.',
              message: 'Add something tasty from the menu.',
              action: FilledButton(
                onPressed: () =>
                    ref.read(homeTabProvider.notifier).select(HomeTab.menu),
                child: const Text('Browse the menu'),
              ),
            )
          : ListView(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.screen,
                AppSpacing.xs,
                AppSpacing.screen,
                AppSpacing.md,
              ),
              children: [
                if (problems.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.md),
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(AppSpacing.md),
                      decoration: BoxDecoration(
                        color: AppColors.dangerTint,
                        borderRadius: AppRadius.controlAll,
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(
                            Icons.error_outline,
                            color: AppColors.dangerText,
                          ),
                          const SizedBox(width: AppSpacing.sm + 4),
                          Expanded(
                            child: Text(
                              '${problems.length == 1 ? 'An item needs' : '${problems.length} items need'} '
                              'attention: change or remove '
                              '${problems.length == 1 ? 'it' : 'them'} to check out.',
                              style: theme.textTheme.bodyMedium?.copyWith(
                                color: AppColors.dangerText,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                for (final item in items)
                  Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.sm + 4),
                    child: _SwipeToRemove(
                      item: item,
                      child: CartLineTile(
                        item: item,
                        problem: problems[item.id],
                        imageUrl: photos[item.productId],
                      ),
                    ),
                  ),
              ],
            ),
      bottomNavigationBar: items.isEmpty
          ? null
          : DecoratedBox(
              decoration: const BoxDecoration(
                color: AppColors.card,
                boxShadow: AppShadows.card,
                borderRadius: BorderRadius.vertical(
                  top: Radius.circular(AppRadius.card),
                ),
              ),
              child: SafeArea(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.screen,
                    AppSpacing.md,
                    AppSpacing.screen,
                    AppSpacing.md,
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              'Subtotal',
                              style: theme.textTheme.titleMedium,
                            ),
                          ),
                          Text(
                            formatNaira(subtotal),
                            style: theme.textTheme.titleLarge,
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Row(
                        children: [
                          const Icon(
                            Icons.info_outline,
                            size: 16,
                            color: AppColors.textFaint,
                          ),
                          const SizedBox(width: AppSpacing.xs + 2),
                          Expanded(
                            child: Text(
                              'Delivery fee and final prices are confirmed at checkout.',
                              style: theme.textTheme.bodySmall,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.md),
                      // Stays enabled: the server re-checks the cart, and an item may have
                      // become available again since it was flagged.
                      PressableScale(
                        child: FilledButton(
                          onPressed: () => Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => const CheckoutScreen(),
                            ),
                          ),
                          style: FilledButton.styleFrom(
                            minimumSize: const Size.fromHeight(52),
                          ),
                          child: const Text('Checkout'),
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

/// Swipe a line to the left to remove it (the Remove button does the same).
class _SwipeToRemove extends ConsumerWidget {
  const _SwipeToRemove({required this.item, required this.child});

  final CartItem item;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Dismissible(
      key: ValueKey('dismiss-${item.id}'),
      direction: DismissDirection.endToStart,
      onDismissed: (_) => ref.read(cartProvider.notifier).remove(item.id),
      background: Container(
        alignment: Alignment.centerRight,
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
        decoration: BoxDecoration(
          color: AppColors.dangerTint,
          borderRadius: AppRadius.cardAll,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'Remove',
              style: Theme.of(context).textTheme.labelLarge
                  ?.copyWith(color: AppColors.dangerText),
            ),
            const SizedBox(width: AppSpacing.sm),
            const Icon(Icons.delete_outline, color: AppColors.dangerText),
          ],
        ),
      ),
      child: child,
    );
  }
}

/// A cart line with a quantity stepper. [problem] is the server's reason why it
/// can't be ordered (SHOP-06), shown in red until the line is changed or removed.
class CartLineTile extends ConsumerWidget {
  const CartLineTile({
    super.key,
    required this.item,
    this.problem,
    this.imageUrl,
  });

  final CartItem item;
  final String? problem;

  /// The product's photo from the current menu, if known.
  final String? imageUrl;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cart = ref.read(cartProvider.notifier);
    final theme = Theme.of(context);
    final hasProblem = problem != null;

    return Container(
      decoration: BoxDecoration(
        color: hasProblem ? AppColors.dangerTint : AppColors.card,
        borderRadius: AppRadius.cardAll,
        border: hasProblem ? Border.all(color: AppColors.danger) : null,
        boxShadow: hasProblem ? null : AppShadows.card,
      ),
      padding: const EdgeInsets.fromLTRB(12, 12, 4, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ProductImage(url: imageUrl, size: 64),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${item.productName} (${item.variantName})',
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    for (final addOn in item.addOns)
                      Text('+ ${addOn.name}', style: theme.textTheme.bodySmall),
                    const SizedBox(height: 2),
                    Text(
                      formatNaira(item.lineTotalKobo),
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: AppColors.lightGreen,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Remove',
                icon: const Icon(Icons.delete_outline),
                color: AppColors.textFaint,
                onPressed: () => cart.remove(item.id),
              ),
            ],
          ),
          if (hasProblem)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm, right: 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(
                    Icons.error_outline,
                    size: 16,
                    color: AppColors.dangerText,
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      problem!,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: AppColors.dangerText,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          Align(
            alignment: Alignment.centerRight,
            child: Padding(
              padding: const EdgeInsets.only(top: AppSpacing.xs, right: 8),
              child: QuantityStepper(
                quantity: item.quantity,
                max: maxQuantity,
                onChanged: (quantity) => cart.setQuantity(item.id, quantity),
                allowZero: true,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
