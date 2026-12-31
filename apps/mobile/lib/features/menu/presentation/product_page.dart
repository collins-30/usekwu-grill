import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/product_image.dart';
import '../../../core/widgets/pressable_scale.dart';
import '../../../core/widgets/quantity_stepper.dart';
import '../../cart/application/cart_controller.dart';
import '../../cart/domain/cart_item.dart';
import '../../home/home_tab.dart';
import '../domain/menu.dart';

/// Opens the product page. [heroTag] is the tag of the photo that was tapped, so it can fly
/// into place (each section uses its own tag: the same dish can be on screen several times).
Future<void> showProductPage(
  BuildContext context,
  MenuProduct product, {
  String? heroTag,
}) {
  return Navigator.of(context).push<void>(
    MaterialPageRoute(
      builder: (_) => ProductPage(product: product, heroTag: heroTag),
    ),
  );
}

/// Product details: choose a size, tick extras, pick a quantity, Add to cart.
class ProductPage extends ConsumerStatefulWidget {
  const ProductPage({super.key, required this.product, this.heroTag});

  final MenuProduct product;
  final String? heroTag;

  @override
  ConsumerState<ProductPage> createState() => _ProductPageState();
}

class _ProductPageState extends ConsumerState<ProductPage> {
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
    final openCart = cartTabOpener(context);
    navigator.pop();
    messenger.showSnackBar(
      SnackBar(
        content: Text(
          added
              ? '$_quantity × ${_product.name} added to your cart'
              : 'Your cart is full. Check out or remove something first.',
        ),
        action: SnackBarAction(label: 'View cart', onPressed: openCart),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final width = MediaQuery.sizeOf(context).width;
    Widget photo = ProductImage.fill(url: _product.imageUrl);
    if (widget.heroTag != null) {
      photo = Hero(tag: widget.heroTag!, child: photo);
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      body: CustomScrollView(
        slivers: [
          SliverAppBar(
            pinned: true,
            expandedHeight: (width * 3 / 4).clamp(200.0, 420.0),
            backgroundColor: AppColors.background,
            leading: Padding(
              padding: const EdgeInsets.all(AppSpacing.xs),
              child: IconButton.filled(
                tooltip: MaterialLocalizations.of(context).backButtonTooltip,
                style: IconButton.styleFrom(
                  backgroundColor: AppColors.card,
                  foregroundColor: AppColors.text,
                ),
                icon: const Icon(Icons.arrow_back),
                onPressed: () => Navigator.of(context).maybePop(),
              ),
            ),
            flexibleSpace: FlexibleSpaceBar(
              collapseMode: CollapseMode.parallax,
              background: photo,
            ),
          ),
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.screen,
              AppSpacing.lg,
              AppSpacing.screen,
              AppSpacing.lg,
            ),
            sliver: SliverList.list(
              children: [
                Text(_product.name, style: theme.textTheme.headlineMedium),
                if (_product.description != null) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    _product.description!,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: AppColors.textSecondary,
                    ),
                  ),
                ],
                const SizedBox(height: AppSpacing.lg),
                _SectionTitle(_product.hasChoices ? 'Choose a size' : 'Size'),
                const SizedBox(height: AppSpacing.sm),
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
                        _SizeTile(
                          variant: variant,
                          selected: variant.id == _variant.id,
                        ),
                    ],
                  ),
                ),
                if (_product.addOns.isNotEmpty) ...[
                  const SizedBox(height: AppSpacing.md),
                  const _SectionTitle('Extras'),
                  const SizedBox(height: AppSpacing.sm),
                  Wrap(
                    spacing: AppSpacing.sm,
                    runSpacing: AppSpacing.sm,
                    children: [
                      for (final addOn in _product.addOns)
                        FilterChip(
                          label: Text(
                            '${addOn.name} · + ${formatNaira(addOn.priceKobo)}',
                          ),
                          selected: _addOnIds.contains(addOn.id),
                          onSelected: (checked) => setState(() {
                            checked
                                ? _addOnIds.add(addOn.id)
                                : _addOnIds.remove(addOn.id);
                          }),
                        ),
                    ],
                  ),
                ],
                const SizedBox(height: AppSpacing.lg),
                Row(
                  children: [
                    const Expanded(child: _SectionTitle('Quantity')),
                    QuantityStepper(
                      quantity: _quantity,
                      onChanged: (q) => setState(() => _quantity = q),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
      // Stays on screen while scrolling, with the live price.
      bottomNavigationBar: DecoratedBox(
        decoration: const BoxDecoration(
          color: AppColors.card,
          boxShadow: AppShadows.card,
        ),
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.screen,
              AppSpacing.sm + 4,
              AppSpacing.screen,
              AppSpacing.sm + 4,
            ),
            child: PressableScale(
              child: FilledButton(
                onPressed: _addToCart,
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52),
                ),
                child: Text('Add to cart · ${formatNaira(_totalKobo)}'),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Text(text, style: Theme.of(context).textTheme.titleMedium),
  );
}

/// A size choice as a white card; the chosen one gets a green border.
class _SizeTile extends StatelessWidget {
  const _SizeTile({required this.variant, required this.selected});

  final MenuOption variant;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Material(
        color: AppColors.card,
        shape: RoundedRectangleBorder(
          borderRadius: AppRadius.controlAll,
          side: BorderSide(
            color: selected ? AppColors.lightGreen : AppColors.border,
            width: selected ? 2 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: RadioListTile<String>(
          value: variant.id,
          shape: RoundedRectangleBorder(borderRadius: AppRadius.controlAll),
          contentPadding: const EdgeInsets.only(left: 4, right: AppSpacing.md),
          title: Text(variant.name, style: theme.textTheme.titleSmall),
          secondary: Text(
            formatNaira(variant.priceKobo),
            style: theme.textTheme.titleSmall?.copyWith(
              color: AppColors.lightGreen,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ),
    );
  }
}
