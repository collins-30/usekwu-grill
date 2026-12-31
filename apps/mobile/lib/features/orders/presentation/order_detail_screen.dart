import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/app_card.dart';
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
        padding: const EdgeInsets.all(AppSpacing.screen),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  formatDateTime(order.createdAt),
                  style: theme.textTheme.bodyMedium,
                ),
              ),
              OrderStatusChip(status: order.status),
            ],
          ),
          if (order.status == 'PENDING_PAYMENT') ...[
            const SizedBox(height: AppSpacing.md),
            AppCard(
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.md),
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
            const SizedBox(height: AppSpacing.md),
            NoticeCard(
              icon: Icons.info_outline,
              child: Text(
                '${order.paymentLabel}. The restaurant will contact you about your money.',
              ),
            ),
          ],
          const SizedBox(height: AppSpacing.lg),
          Text('Items', style: theme.textTheme.titleMedium),
          const SizedBox(height: AppSpacing.sm),
          AppCard(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
              child: Column(
                children: [
                  for (final line in order.items) OrderLineTile(line: line),
                  const Divider(height: AppSpacing.lg),
                  TotalRow(label: 'Subtotal', kobo: order.subtotalKobo),
                  TotalRow(
                    label:
                        'Delivery${order.deliveryZoneName == null ? '' : ' (${order.deliveryZoneName})'}',
                    kobo: order.deliveryFeeKobo,
                  ),
                  TotalRow(label: 'Total', kobo: order.totalKobo, bold: true),
                ],
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          Text('Delivery', style: theme.textTheme.titleMedium),
          const SizedBox(height: AppSpacing.sm),
          AppCard(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.md),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (order.deliveryAddress != null)
                    _InfoLine(Icons.place_outlined, order.deliveryAddress!),
                  if (order.deliveryLandmark != null)
                    _InfoLine(
                      Icons.flag_outlined,
                      'Landmark: ${order.deliveryLandmark}',
                    ),
                  _InfoLine(
                    Icons.phone_outlined,
                    'Phone: ${order.contactPhone}',
                  ),
                  if (order.notes != null)
                    _InfoLine(Icons.edit_note, 'Notes: ${order.notes}'),
                ],
              ),
            ),
          ),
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

class _InfoLine extends StatelessWidget {
  const _InfoLine(this.icon, this.text);

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 20, color: AppColors.lightGreen),
          const SizedBox(width: AppSpacing.sm + 4),
          Expanded(
            child: Text(text, style: Theme.of(context).textTheme.bodyLarge),
          ),
        ],
      ),
    );
  }
}
