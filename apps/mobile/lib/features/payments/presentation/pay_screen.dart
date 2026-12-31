import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/app_card.dart';
import '../../home/home_tab.dart';
import '../../orders/data/orders_repository.dart';
import '../../orders/domain/order.dart';
import '../data/payments_repository.dart';
import 'card_checkout_screen.dart';
import 'payment_result_screen.dart';
import 'transfer_screen.dart';

/// Opens the card page. Swapped out in tests (a web view can't run there).
typedef OpenCheckout = Future<CheckoutExit?> Function(
  BuildContext context,
  Uri uri,
);

final openCheckoutProvider = Provider<OpenCheckout>(
  (ref) =>
      (context, uri) => Navigator.of(context).push<CheckoutExit>(
        MaterialPageRoute(builder: (_) => CardCheckoutScreen(checkoutUri: uri)),
      ),
);

/// "How do you want to pay?" Shown right after placing an order, and from the
/// order page while it is unpaid.
class PayScreen extends ConsumerStatefulWidget {
  const PayScreen({super.key, required this.order, this.justPlaced = false});

  final Order order;
  final bool justPlaced;

  @override
  ConsumerState<PayScreen> createState() => _PayScreenState();
}

class _PayScreenState extends ConsumerState<PayScreen> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } on ApiException catch (error) {
      if (mounted) await _showError(error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showError(ApiException error) async {
    // Paid, cancelled or out of time: nothing to pay here any more.
    const closed = {'ORDER_NOT_PAYABLE', 'PAYMENT_WINDOW_CLOSED'};
    if (closed.contains(error.code)) {
      ref.invalidate(myOrdersProvider);
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          content: Text(error.message),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      if (!mounted) return;
      ref.read(homeTabProvider.notifier).select(HomeTab.orders);
      Navigator.of(context).popUntil((route) => route.isFirst);
      return;
    }
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(error.message)));
  }

  Future<void> _payByCard() => _run(() async {
    final order = widget.order;
    final checkout = await ref
        .read(paymentsRepositoryProvider)
        .startCard(order.id);
    if (!mounted) return;
    final exit = await ref.read(openCheckoutProvider)(context, checkout.uri);
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => PaymentResultScreen(
          orderId: order.id,
          orderNumber: order.number,
          quickCheck: exit != CheckoutExit.returned,
        ),
      ),
    );
  });

  Future<void> _payByTransfer() => _run(() async {
    final order = widget.order;
    final instructions = await ref
        .read(paymentsRepositoryProvider)
        .chooseTransfer(order.id);
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => TransferScreen(
          orderNumber: order.number,
          instructions: instructions,
        ),
      ),
    );
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final order = widget.order;
    return Scaffold(
      appBar: AppBar(title: Text('Order #${order.number}')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.screen),
        children: [
          if (widget.justPlaced) ...[
            Center(
              child: Container(
                width: 80,
                height: 80,
                decoration: const BoxDecoration(
                  color: AppColors.greenTint,
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.check_circle,
                  size: 48,
                  color: AppColors.success,
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Text(
              'Order #${order.number} placed',
              textAlign: TextAlign.center,
              style: theme.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 24),
          ],
          Text(
            'How do you want to pay?',
            style: theme.textTheme.headlineSmall?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            'Total ${formatNaira(order.totalKobo)}',
            style: theme.textTheme.titleMedium?.copyWith(
              color: AppColors.lightGreen,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          _Option(
            icon: Icons.credit_card,
            title: 'Pay with card',
            subtitle: 'Visa, Mastercard or Verve, through Monnify',
            onTap: _busy ? null : _payByCard,
          ),
          const SizedBox(height: AppSpacing.sm + 4),
          _Option(
            icon: Icons.account_balance,
            title: 'Bank transfer',
            subtitle: 'Send money to the restaurant. Confirmed when the restaurant sees it.',
            onTap: _busy ? null : _payByTransfer,
          ),
          if (_busy) ...[
            const SizedBox(height: 24),
            const Center(child: CircularProgressIndicator()),
          ],
          const SizedBox(height: 24),
          Text(
            'Your order is held while you pay. Unpaid orders are cancelled after a while.',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}

class _Option extends StatelessWidget {
  const _Option({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 10,
        ),
        leading: Container(
          width: 48,
          height: 48,
          decoration: BoxDecoration(
            color: AppColors.greenTint,
            borderRadius: AppRadius.controlAll,
          ),
          child: Icon(icon, color: AppColors.lightGreen, size: 26),
        ),
        title: Text(
          title,
          style: Theme.of(context).textTheme.titleMedium
              ?.copyWith(fontWeight: FontWeight.w700),
        ),
        subtitle: Text(subtitle),
        trailing: const Icon(Icons.chevron_right),
        enabled: onTap != null,
        onTap: onTap,
      ),
    );
  }
}
