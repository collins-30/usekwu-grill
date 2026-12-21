import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/utils/money.dart';
import '../../checkout/presentation/checkout_screen.dart';
import '../application/cart_controller.dart';
import '../application/cart_problems.dart';
import '../domain/cart_item.dart';

class CartScreen extends ConsumerWidget {
  const CartScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final items = ref.watch(cartProvider);
    final problems = ref.watch(cartProblemsProvider);
    final subtotal = ref.watch(cartSubtotalProvider);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Your cart')),
      body: items.isEmpty
          ? const Center(child: Text('Your cart is empty.'))
          : ListView(
              padding: const EdgeInsets.only(bottom: 16),
              children: [
                if (problems.isNotEmpty)
                  Container(
                    width: double.infinity,
                    color: theme.colorScheme.errorContainer,
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      '${problems.length == 1 ? 'An item needs' : '${problems.length} items need'} '
                      'attention: change or remove '
                      '${problems.length == 1 ? 'it' : 'them'} to check out.',
                      style: TextStyle(
                        color: theme.colorScheme.onErrorContainer,
                      ),
                    ),
                  ),
                for (final item in items)
                  CartLineTile(item: item, problem: problems[item.id]),
              ],
            ),
      bottomNavigationBar: items.isEmpty
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(16),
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
                          style: theme.textTheme.titleMedium,
                        ),
                      ],
                    ),
                    Text(
                      'Delivery fee and final prices are confirmed at checkout.',
                      style: theme.textTheme.bodySmall,
                    ),
                    const SizedBox(height: 12),
                    // Stays enabled: the server re-checks the cart, and an item may have
                    // become available again since it was flagged.
                    FilledButton(
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => const CheckoutScreen(),
                        ),
                      ),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                      child: const Text('Checkout'),
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}

/// A cart line with a quantity stepper. [problem] is the server's reason why it
/// can't be ordered (SHOP-06), shown in red until the line is changed or removed.
class CartLineTile extends ConsumerWidget {
  const CartLineTile({super.key, required this.item, this.problem});

  final CartItem item;
  final String? problem;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cart = ref.read(cartProvider.notifier);
    final theme = Theme.of(context);
    final hasProblem = problem != null;

    return Container(
      color: hasProblem
          ? theme.colorScheme.errorContainer.withValues(alpha: 0.4)
          : null,
      padding: const EdgeInsets.fromLTRB(16, 12, 8, 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${item.productName} (${item.variantName})',
                  style: theme.textTheme.titleSmall,
                ),
                for (final addOn in item.addOns)
                  Text('+ ${addOn.name}', style: theme.textTheme.bodySmall),
                Text(
                  formatNaira(item.lineTotalKobo),
                  style: theme.textTheme.bodyMedium,
                ),
                if (hasProblem)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Row(
                      children: [
                        Icon(
                          Icons.error_outline,
                          size: 16,
                          color: theme.colorScheme.error,
                        ),
                        const SizedBox(width: 4),
                        Expanded(
                          child: Text(
                            problem!,
                            style: TextStyle(color: theme.colorScheme.error),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
          QuantityStepper(
            quantity: item.quantity,
            max: maxQuantity,
            onChanged: (quantity) => cart.setQuantity(item.id, quantity),
            allowZero: true,
          ),
          IconButton(
            tooltip: 'Remove',
            icon: const Icon(Icons.delete_outline),
            onPressed: () => cart.remove(item.id),
          ),
        ],
      ),
    );
  }
}

/// − 2 + buttons. With [allowZero], going below 1 calls onChanged(0) (remove).
class QuantityStepper extends StatelessWidget {
  const QuantityStepper({
    super.key,
    required this.quantity,
    required this.onChanged,
    this.max = maxQuantity,
    this.allowZero = false,
  });

  final int quantity;
  final int max;
  final bool allowZero;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          tooltip: 'Less',
          icon: const Icon(Icons.remove_circle_outline),
          onPressed: quantity > 1 || allowZero
              ? () => onChanged(quantity - 1)
              : null,
        ),
        Text('$quantity', style: Theme.of(context).textTheme.titleMedium),
        IconButton(
          tooltip: 'More',
          icon: const Icon(Icons.add_circle_outline),
          onPressed: quantity < max ? () => onChanged(quantity + 1) : null,
        ),
      ],
    );
  }
}
