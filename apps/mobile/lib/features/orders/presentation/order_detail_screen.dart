import 'package:material_ui/material_ui.dart';

import '../../../core/utils/dates.dart';
import '../../../core/utils/money.dart';
import '../../payments/domain/payment.dart';
import '../../payments/presentation/pay_screen.dart';
import '../domain/order.dart';
import 'my_orders_screen.dart';

class OrderDetailScreen extends StatelessWidget {
  const OrderDetailScreen({super.key, required this.order});

  final Order order;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: Text('Order #${order.number}')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(child: Text(formatDateTime(order.createdAt))),
              OrderStatusChip(status: order.status),
            ],
          ),
          if (order.status == 'PENDING_PAYMENT') ...[
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(order.paymentLabel, style: theme.textTheme.titleSmall),
                    const SizedBox(height: 4),
                    Text(
                      order.paymentState == PaymentState.pending &&
                              order.paymentMethod == 'TRANSFER'
                          ? "We'll confirm your order once the restaurant sees your transfer."
                          : 'This order is waiting for payment.',
                      style: theme.textTheme.bodyMedium,
                    ),
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => PayScreen(order: order),
                        ),
                      ),
                      child: Text(
                        order.paymentState == PaymentState.unpaid
                            ? 'Pay now'
                            : 'Payment options',
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
          if (order.status == 'CANCELLED' &&
              (order.paymentState == PaymentState.review ||
                  order.paymentState == PaymentState.refunded)) ...[
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Text(
                  '${order.paymentLabel}. The restaurant will contact you about your money.',
                ),
              ),
            ),
          ],
          const SizedBox(height: 16),
          Text('Items', style: theme.textTheme.titleMedium),
          for (final line in order.items) OrderLineTile(line: line),
          const Divider(),
          TotalRow(label: 'Subtotal', kobo: order.subtotalKobo),
          TotalRow(
            label:
                'Delivery${order.deliveryZoneName == null ? '' : ' (${order.deliveryZoneName})'}',
            kobo: order.deliveryFeeKobo,
          ),
          TotalRow(label: 'Total', kobo: order.totalKobo, bold: true),
          const SizedBox(height: 16),
          Text('Delivery', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          if (order.deliveryAddress != null) Text(order.deliveryAddress!),
          if (order.deliveryLandmark != null)
            Text('Landmark: ${order.deliveryLandmark}'),
          Text('Phone: ${order.contactPhone}'),
          if (order.notes != null) ...[
            const SizedBox(height: 8),
            Text('Notes: ${order.notes}'),
          ],
        ],
      ),
    );
  }
}

/// "2 × Grilled Chicken (Large)  + Extra Chips   ₦15,000"
class OrderLineTile extends StatelessWidget {
  const OrderLineTile({super.key, required this.line});

  final OrderLine line;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      title: Text(
        '${line.quantity} × ${line.productName} (${line.variantName})',
      ),
      subtitle: line.addOns.isEmpty
          ? null
          : Text(line.addOns.map((a) => '+ ${a.name}').join(', ')),
      trailing: Text(formatNaira(line.lineTotalKobo)),
    );
  }
}

class TotalRow extends StatelessWidget {
  const TotalRow({
    super.key,
    required this.label,
    required this.kobo,
    this.bold = false,
  });

  final String label;
  final int kobo;
  final bool bold;

  @override
  Widget build(BuildContext context) {
    final style = bold
        ? Theme.of(context).textTheme.titleMedium
              ?.copyWith(fontWeight: FontWeight.bold)
        : Theme.of(context).textTheme.bodyLarge;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: [
          Expanded(child: Text(label, style: style)),
          Text(formatNaira(kobo), style: style),
        ],
      ),
    );
  }
}
