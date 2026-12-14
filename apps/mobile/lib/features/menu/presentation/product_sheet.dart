import 'package:material_ui/material_ui.dart';

import '../../../core/utils/money.dart';
import '../domain/menu.dart';
import 'menu_screen.dart';

/// Product details: sizes with prices and optional add-ons.
/// (Ordering comes in a later phase.)
Future<void> showProductSheet(BuildContext context, MenuProduct product) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (context) => DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.6,
      maxChildSize: 0.9,
      builder: (context, controller) =>
          _ProductDetails(product: product, controller: controller),
    ),
  );
}

class _ProductDetails extends StatelessWidget {
  const _ProductDetails({required this.product, required this.controller});

  final MenuProduct product;
  final ScrollController controller;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListView(
      controller: controller,
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
      children: [
        Row(
          children: [
            ProductImage(url: product.imageUrl, size: 72),
            const SizedBox(width: 16),
            Expanded(
              child: Text(
                product.name,
                style: theme.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ],
        ),
        if (product.description != null) ...[
          const SizedBox(height: 12),
          Text(product.description!, style: theme.textTheme.bodyLarge),
        ],
        const SizedBox(height: 16),
        Text(
          product.hasChoices ? 'Sizes' : 'Price',
          style: theme.textTheme.titleMedium,
        ),
        for (final variant in product.variants) _OptionRow(option: variant),
        if (product.addOns.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text('Add-ons', style: theme.textTheme.titleMedium),
          for (final addOn in product.addOns)
            _OptionRow(option: addOn, prefix: '+ '),
        ],
      ],
    );
  }
}

class _OptionRow extends StatelessWidget {
  const _OptionRow({required this.option, this.prefix = ''});

  final MenuOption option;
  final String prefix;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      dense: true,
      contentPadding: EdgeInsets.zero,
      title: Text(option.name),
      trailing: Text('$prefix${formatNaira(option.priceKobo)}'),
    );
  }
}
