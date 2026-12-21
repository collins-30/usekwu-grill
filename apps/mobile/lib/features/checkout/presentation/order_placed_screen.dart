import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/utils/money.dart';
import '../../home/home_tab.dart';
import '../../orders/domain/order.dart';

/// Shown after a successful checkout. Payment comes in the next phase.
class OrderPlacedScreen extends ConsumerWidget {
  const OrderPlacedScreen({super.key, required this.order});

  final Order order;

  void _goTo(BuildContext context, WidgetRef ref, HomeTab tab) {
    ref.read(homeTabProvider.notifier).select(tab);
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Icon(
                Icons.check_circle,
                size: 72,
                color: theme.colorScheme.primary,
              ),
              const SizedBox(height: 16),
              Text(
                'Order #${order.number} placed, awaiting payment',
                textAlign: TextAlign.center,
                style: theme.textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'Total ${formatNaira(order.totalKobo)}. Paying in the app is coming soon; '
                "we'll confirm your order once payment is received.",
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyLarge,
              ),
              const SizedBox(height: 32),
              FilledButton(
                onPressed: () => _goTo(context, ref, HomeTab.orders),
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                child: const Text('View my orders'),
              ),
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: () => _goTo(context, ref, HomeTab.menu),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
                child: const Text('Back to menu'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
