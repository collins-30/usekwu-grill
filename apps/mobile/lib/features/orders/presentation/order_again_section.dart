import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/dates.dart';
import '../../../core/widgets/pressable_scale.dart';
import '../../../core/widgets/product_image.dart';
import '../../../core/widgets/section_header.dart';
import '../../cart/application/cart_controller.dart';
import '../../menu/domain/menu.dart';
import '../../menu/presentation/product_card.dart';
import '../application/reorder.dart';
import '../data/orders_repository.dart';
import '../domain/order.dart';

/// "Order again" on Home: up to 5 recent orders that went ahead. Hidden while the orders load,
/// if they can't load, and when there is nothing to show. No old totals: reordering uses
/// today's menu and prices.
class OrderAgainSection extends ConsumerWidget {
  const OrderAgainSection({super.key, required this.menu});

  final Menu menu;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orders = recentReorderable(
      ref.watch(myOrdersProvider).value ?? const [],
    );
    if (orders.isEmpty) return const SizedBox.shrink();

    final photos = {
      for (final category in menu.categories)
        for (final product in category.products) product.id: product.imageUrl,
    };
    final scaler = MediaQuery.textScalerOf(context);
    // Photo row + up to 2 lines of items + date + button, at the current text size.
    final height =
        72 +
        12 +
        scaler.scale(AppTextSizes.body) * 1.4 * 2 +
        scaler.scale(AppTextSizes.small) * 1.4 +
        8 +
        48 +
        24;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionHeader(title: 'Order again'),
        SizedBox(
          height: height,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screen),
            itemCount: orders.length,
            separatorBuilder: (_, _) => const SizedBox(width: 12),
            itemBuilder: (context, i) =>
                _OrderAgainCard(order: orders[i], menu: menu, photos: photos),
          ),
        ),
      ],
    );
  }
}

class _OrderAgainCard extends ConsumerWidget {
  const _OrderAgainCard({
    required this.order,
    required this.menu,
    required this.photos,
  });

  final Order order;
  final Menu menu;
  final Map<String, String?> photos;

  void _reorder(BuildContext context, WidgetRef ref) {
    final result = reorder(order, menu, ref.read(cartProvider.notifier));
    showCartSnackBar(context, reorderMessage(result));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final items = order.items
        .map((l) => '${l.quantity} × ${l.productName}')
        .join(', ');
    final firstPhoto = order.items
        .map((l) => photos[l.productId])
        .firstWhere((url) => url != null && url.isNotEmpty, orElse: () => null);

    return PressableScale(
      child: Container(
        width: 248,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: AppRadius.cardAll,
          boxShadow: AppShadows.card,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                ProductImage(url: firstPhoto, size: 72),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Order #${order.number}',
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        formatDateTime(order.createdAt),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Expanded(
              child: Text(
                items,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium,
              ),
            ),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: () => _reorder(context, ref),
                icon: const Icon(Icons.replay, size: 18),
                label: const Text('Order again'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
