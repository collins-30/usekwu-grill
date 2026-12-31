import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/empty_state.dart';
import '../../../core/widgets/error_view.dart';
import '../../../core/widgets/shimmer.dart';
import '../data/orders_repository.dart';
import '../domain/order.dart';
import 'order_detail_screen.dart';

class MyOrdersScreen extends ConsumerWidget {
  const MyOrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orders = ref.watch(myOrdersProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('My orders')),
      body: orders.when(
        loading: () => const _OrdersSkeleton(),
        error: (error, _) => ErrorView(
          error: error,
          onRetry: () => ref.invalidate(myOrdersProvider),
        ),
        data: (orders) => RefreshIndicator(
          color: AppColors.lightGreen,
          onRefresh: () => ref.refresh(myOrdersProvider.future),
          child: orders.isEmpty
              ? ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: const [
                    SizedBox(height: 80),
                    EmptyState(
                      icon: Icons.receipt_long_outlined,
                      title: 'No orders yet.',
                      message: 'Orders you place will show up here.',
                    ),
                  ],
                )
              : ListView.separated(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.screen,
                    AppSpacing.xs,
                    AppSpacing.screen,
                    AppSpacing.lg,
                  ),
                  itemCount: orders.length,
                  separatorBuilder: (_, _) =>
                      const SizedBox(height: AppSpacing.sm + 4),
                  itemBuilder: (context, index) =>
                      _OrderTile(order: orders[index]),
                ),
        ),
      ),
    );
  }
}

class _OrderTile extends StatelessWidget {
  const _OrderTile({required this.order});

  final Order order;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AppCard(
      child: InkWell(
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => OrderDetailScreen(order: order)),
        ),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Order #${order.number}',
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  OrderStatusChip(status: order.status),
                ],
              ),
              const SizedBox(height: AppSpacing.xs),
              Text(
                '${formatDateTime(order.createdAt)} · '
                '${order.itemCount} item${order.itemCount == 1 ? '' : 's'}',
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: AppSpacing.sm),
              Row(
                children: [
                  Expanded(
                    child:
                        order.status == 'PENDING_PAYMENT' ||
                            order.status == 'CANCELLED'
                        ? Text(
                            order.paymentLabel,
                            style: theme.textTheme.bodySmall,
                          )
                        : const SizedBox.shrink(),
                  ),
                  Text(
                    formatNaira(order.totalKobo),
                    style: theme.textTheme.titleMedium?.copyWith(
                      color: AppColors.lightGreen,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class OrderStatusChip extends StatelessWidget {
  const OrderStatusChip({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final (background, foreground) = switch (status) {
      'PENDING_PAYMENT' => (AppColors.warningTint, AppColors.text),
      'CANCELLED' => (AppColors.dangerTint, AppColors.dangerText),
      _ => (AppColors.greenTint, AppColors.deepGreen),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: background,
        borderRadius: AppRadius.chipAll,
      ),
      child: Text(
        orderStatusLabel(status),
        style: Theme.of(context).textTheme.labelMedium
            ?.copyWith(color: foreground),
      ),
    );
  }
}

/// Skeleton order cards while the list loads.
class _OrdersSkeleton extends StatelessWidget {
  const _OrdersSkeleton();

  @override
  Widget build(BuildContext context) {
    return ListView.separated(
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.screen,
        AppSpacing.xs,
        AppSpacing.screen,
        AppSpacing.lg,
      ),
      itemCount: 4,
      separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.sm + 4),
      itemBuilder: (_, _) => const ExcludeSemantics(
        child: AppCard(
          child: Padding(
            padding: EdgeInsets.all(AppSpacing.md),
            child: Shimmer(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      ShimmerBox(width: 100, height: 16),
                      Spacer(),
                      ShimmerBox(width: 80, height: 22, radius: 11),
                    ],
                  ),
                  SizedBox(height: AppSpacing.sm),
                  ShimmerBox(width: 160),
                  SizedBox(height: AppSpacing.sm + 4),
                  Align(
                    alignment: Alignment.centerRight,
                    child: ShimmerBox(width: 70, height: 16),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
