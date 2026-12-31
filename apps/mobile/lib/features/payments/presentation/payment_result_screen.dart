import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../home/home_tab.dart';
import '../../orders/data/orders_repository.dart';
import '../data/payments_repository.dart';
import '../domain/payment.dart';

/// After the card page: asks the server again and again (with growing pauses)
/// until the payment is settled or about a minute has passed. Success is shown
/// only when the server says so (REL-04).
class PaymentResultScreen extends ConsumerStatefulWidget {
  const PaymentResultScreen({
    super.key,
    required this.orderId,
    required this.orderNumber,
    this.quickCheck = false,
  });

  final String orderId;
  final int orderNumber;

  /// The customer closed the card page themselves: check only briefly.
  final bool quickCheck;

  @override
  ConsumerState<PaymentResultScreen> createState() =>
      _PaymentResultScreenState();
}

class _PaymentResultScreenState extends ConsumerState<PaymentResultScreen> {
  PaymentState? _state; // null while the first answer is awaited
  bool _checking = true;
  int _run = 0;

  @override
  void initState() {
    super.initState();
    unawaited(_poll());
  }

  @override
  void dispose() {
    _run++; // stops a running poll
    super.dispose();
  }

  Future<void> _poll() async {
    final run = ++_run;
    setState(() => _checking = true);
    final repository = ref.read(paymentsRepositoryProvider);
    var delays = ref.read(paymentPollDelaysProvider);
    if (widget.quickCheck) delays = delays.take(3).toList();

    for (final delay in delays) {
      if (delay > Duration.zero) await Future<void>.delayed(delay);
      if (!mounted || run != _run) return;
      try {
        final status = await repository.status(widget.orderId);
        if (!mounted || run != _run) return;
        setState(() => _state = status.state);
        if (status.state.isFinal || status.state == PaymentState.failed) break;
      } catch (_) {
        // No connection right now: keep trying; never treat this as paid.
      }
    }
    if (!mounted || run != _run) return;
    ref.invalidate(myOrdersProvider);
    setState(() => _checking = false);
  }

  void _goTo(HomeTab tab) {
    ref.read(homeTabProvider.notifier).select(tab);
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  @override
  Widget build(BuildContext context) {
    final state = _state;
    final view = switch (state) {
      _
          when _checking &&
              (state == null ||
                  !state.isFinal && state != PaymentState.failed) =>
        const _View(
          icon: null,
          title: 'Checking your payment…',
          message: 'This usually takes a few seconds.',
        ),
      PaymentState.paid => _View(
        icon: Icons.check_circle,
        title: 'Payment confirmed',
        message:
            'Order #${widget.orderNumber} is confirmed and on its way to the kitchen.',
      ),
      PaymentState.failed || PaymentState.unpaid => const _View(
        icon: Icons.error_outline,
        title: 'Payment failed, try again',
        message: 'No money was taken for this attempt. You can try again or pay by bank transfer.',
        tryAgain: true,
      ),
      PaymentState.cancelled => const _View(
        icon: Icons.timer_off_outlined,
        title: 'This order was cancelled',
        message: 'The time to pay ran out. If money left your account, the restaurant will refund it.',
      ),
      PaymentState.review || PaymentState.refunded => const _View(
        icon: Icons.manage_search,
        title: "We're checking your payment",
        message:
            'Something needs a closer look. The restaurant will contact you.',
      ),
      _ => const _View(
        icon: Icons.hourglass_top,
        title: "Payment pending, we'll update you",
        message:
            "If you paid, your order will be confirmed automatically; check My orders. "
            "If you didn't finish paying, try again.",
        tryAgain: true,
        checkAgain: true,
      ),
    };

    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text('Order #${widget.orderNumber}'),
        automaticallyImplyLeading: false,
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (view.icon == null)
                const Center(child: CircularProgressIndicator())
              else
                Center(
                  child: Container(
                    width: 96,
                    height: 96,
                    decoration: BoxDecoration(
                      color: _tint(state),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(view.icon, size: 52, color: _iconColor(state)),
                  ),
                ),
              const SizedBox(height: 16),
              Text(
                view.title,
                textAlign: TextAlign.center,
                style: theme.textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                view.message,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyLarge,
              ),
              const SizedBox(height: 32),
              if (view.tryAgain && !_checking) ...[
                FilledButton(
                  onPressed: () => Navigator.of(context).pop(),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  child: const Text('Try again'),
                ),
                const SizedBox(height: 8),
              ],
              if (view.checkAgain && !_checking) ...[
                OutlinedButton(
                  onPressed: _poll,
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                  child: const Text('Check again'),
                ),
                const SizedBox(height: 8),
              ],
              if (view.icon != null)
                TextButton(
                  onPressed: () => _goTo(HomeTab.orders),
                  child: const Text('View my orders'),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _View {
  const _View({
    required this.icon,
    required this.title,
    required this.message,
    this.tryAgain = false,
    this.checkAgain = false,
  });

  final IconData? icon;
  final String title;
  final String message;
  final bool tryAgain;
  final bool checkAgain;
}

/// Calm colours for the result: green only when the server said paid.
Color _tint(PaymentState? state) => switch (state) {
  PaymentState.paid => AppColors.greenTint,
  PaymentState.failed || PaymentState.unpaid => AppColors.dangerTint,
  _ => AppColors.warningTint,
};

Color _iconColor(PaymentState? state) => switch (state) {
  PaymentState.paid => AppColors.success,
  PaymentState.failed || PaymentState.unpaid => AppColors.dangerText,
  _ => AppColors.deepGreen,
};
