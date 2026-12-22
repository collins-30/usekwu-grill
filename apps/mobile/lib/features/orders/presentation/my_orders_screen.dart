import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/utils/dates.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/error_view.dart';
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
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) => ErrorView(
          error: error,
          onRetry: () => ref.invalidate(myOrdersProvider),
        ),
        data: (orders) => RefreshIndicator(
          onRefresh: () => ref.refresh(myOrdersProvider.future),
          child: orders.isEmpty
              ? ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: const [
                    SizedBox(height: 120),
                    Center(child: Text('No orders yet.')),
                  ],
                )
              : ListView.separated(
                  physics: const AlwaysScrollableScrollPhysics(),
                  itemCount: orders.length,
                  separatorBuilder: (_, _) => const Divider(height: 1),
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
    return ListTile(
      title: Text('Order #${order.number}'),
      subtitle: Text(
        '${formatDateTime(order.createdAt)} · '
        '${order.itemCount} item${order.itemCount == 1 ? '' : 's'}',
      ),
      trailing: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Text(
            formatNaira(order.totalKobo),
            style: Theme.of(context).textTheme.titleSmall,
          ),
          OrderStatusChip(status: order.status),
          if (order.status == 'PENDING_PAYMENT' || order.status == 'CANCELLED')
            Text(
              order.paymentLabel,
              style: Theme.of(context).textTheme.bodySmall,
            ),
        ],
      ),
      onTap: () => Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => OrderDetailScreen(order: order)),
      ),
    );
  }
}

class OrderStatusChip extends StatelessWidget {
  const OrderStatusChip({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final pending = status == 'PENDING_PAYMENT';
    return Text(
      orderStatusLabel(status),
      style: TextStyle(
        fontSize: 12,
        fontWeight: FontWeight.w600,
        color: pending ? scheme.tertiary : scheme.primary,
      ),
    );
  }
}
