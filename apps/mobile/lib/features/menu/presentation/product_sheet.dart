import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/utils/money.dart';
import '../../cart/application/cart_controller.dart';
import '../../cart/domain/cart_item.dart';
import '../../cart/presentation/cart_screen.dart';
import '../domain/menu.dart';
import 'menu_screen.dart';

/// Product details: choose a size, tick extras, pick a quantity, Add to cart.
Future<void> showProductSheet(BuildContext context, MenuProduct product) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (context) => DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.75,
      maxChildSize: 0.95,
      builder: (context, controller) =>
          ProductSheet(product: product, controller: controller),
    ),
  );
}

class ProductSheet extends ConsumerStatefulWidget {
  const ProductSheet({super.key, required this.product, this.controller});

  final MenuProduct product;
  final ScrollController? controller;

  @override
  ConsumerState<ProductSheet> createState() => _ProductSheetState();
}

class _ProductSheetState extends ConsumerState<ProductSheet> {
  late MenuOption _variant = widget.product.variants.first;
  final Set<String> _addOnIds = {};
  var _quantity = 1;

  MenuProduct get _product => widget.product;

  List<MenuOption> get _chosenAddOns =>
      _product.addOns.where((a) => _addOnIds.contains(a.id)).toList();

  /// Live, display-only price (the server confirms it at checkout).
  int get _totalKobo =>
      (_variant.priceKobo +
          _chosenAddOns.fold<int>(0, (sum, a) => sum + a.priceKobo)) *
      _quantity;

  void _addToCart() {
    final added = ref
        .read(cartProvider.notifier)
        .add(
          productId: _product.id,
          productName: _product.name,
          variantId: _variant.id,
          variantName: _variant.name,
          unitPriceKobo: _variant.priceKobo,
          addOns: [
            for (final a in _chosenAddOns)
              CartAddOn(id: a.id, name: a.name, priceKobo: a.priceKobo),
          ],
          quantity: _quantity,
        );
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    navigator.pop();
    messenger.showSnackBar(
      SnackBar(
        content: Text(
          added
              ? '$_quantity × ${_product.name} added to your cart'
              : 'Your cart is full. Check out or remove something first.',
        ),
        action: SnackBarAction(
          label: 'View cart',
          onPressed: () => navigator.push(
            MaterialPageRoute(builder: (_) => const CartScreen()),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      children: [
        Expanded(
          child: ListView(
            controller: widget.controller,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            children: [
              Row(
                children: [
                  ProductImage(url: _product.imageUrl, size: 72),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Text(
                      _product.name,
                      style: theme.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ],
              ),
              if (_product.description != null) ...[
                const SizedBox(height: 12),
                Text(_product.description!, style: theme.textTheme.bodyLarge),
              ],
              const SizedBox(height: 16),
              Text(
                _product.hasChoices ? 'Choose a size' : 'Size',
                style: theme.textTheme.titleMedium,
              ),
              RadioGroup<String>(
                groupValue: _variant.id,
                onChanged: (id) => setState(
                  () => _variant = _product.variants.firstWhere(
                    (v) => v.id == id,
                  ),
                ),
                child: Column(
                  children: [
                    for (final variant in _product.variants)
                      RadioListTile<String>(
                        contentPadding: EdgeInsets.zero,
                        value: variant.id,
                        title: Text(variant.name),
                        secondary: Text(formatNaira(variant.priceKobo)),
                      ),
                  ],
                ),
              ),
              if (_product.addOns.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text('Extras', style: theme.textTheme.titleMedium),
                for (final addOn in _product.addOns)
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: _addOnIds.contains(addOn.id),
                    title: Text(addOn.name),
                    secondary: Text('+ ${formatNaira(addOn.priceKobo)}'),
                    onChanged: (checked) => setState(() {
                      checked == true
                          ? _addOnIds.add(addOn.id)
                          : _addOnIds.remove(addOn.id);
                    }),
                  ),
              ],
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: Text('Quantity', style: theme.textTheme.titleMedium),
                  ),
                  QuantityStepper(
                    quantity: _quantity,
                    onChanged: (q) => setState(() => _quantity = q),
                  ),
                ],
              ),
            ],
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            child: FilledButton(
              onPressed: _addToCart,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              child: Text('Add to cart · ${formatNaira(_totalKobo)}'),
            ),
          ),
        ),
      ],
    );
  }
}
