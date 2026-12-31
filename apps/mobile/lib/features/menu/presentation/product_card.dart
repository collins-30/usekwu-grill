import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_tokens.dart';
import '../../../core/utils/money.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/food_card.dart';
import '../../cart/application/cart_controller.dart';
import '../../home/fly_to_cart.dart';
import '../../home/home_tab.dart';
import '../domain/menu.dart';
import 'product_page.dart';

/// "₦3,500", or "from ₦3,500" when there are several sizes.
String priceLabel(MenuProduct product) {
  final price = formatNaira(product.fromPriceKobo);
  return product.hasChoices ? 'from $price' : price;
}

/// Opens the product page.
void openProduct(
  BuildContext context,
  MenuProduct product, {
  String? heroTag,
}) => showProductPage(context, product, heroTag: heroTag);

/// The "+" on a card. A dish with exactly one size goes straight into the cart; with more
/// sizes it opens the product page, so nobody gets a size they didn't choose.
///
/// [flyFrom] is the "+" button: when the dish goes in, a small photo flies from it to the Cart
/// tab.
void quickAdd(
  BuildContext context,
  WidgetRef ref,
  MenuProduct product, {
  BuildContext? flyFrom,
}) {
  if (product.variants.length != 1) {
    openProduct(context, product);
    return;
  }
  final size = product.variants.single;
  final added = ref
      .read(cartProvider.notifier)
      .add(
        productId: product.id,
        productName: product.name,
        variantId: size.id,
        variantName: size.name,
        unitPriceKobo: size.priceKobo,
        addOns: const [],
        quantity: 1,
      );
  if (added && flyFrom != null && flyFrom.mounted) {
    flyToCart(flyFrom, imageUrl: product.imageUrl);
  }
  showCartSnackBar(
    context,
    added
        ? '1 × ${product.name} added to your cart'
        : 'Your cart is full. Check out or remove something first.',
  );
}

/// The "added" / "cart is full" message, with a "View cart" button that opens the Cart tab.
void showCartSnackBar(BuildContext context, String message) {
  final messenger = ScaffoldMessenger.of(context);
  final openCart = cartTabOpener(context);
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(message),
        action: SnackBarAction(label: 'View cart', onPressed: openCart),
      ),
    );
}

/// A menu product as a [FoodCard]. [section] makes the Hero tag unique when the same dish is
/// on screen more than once (banner, grid, search).
class ProductCard extends ConsumerStatefulWidget {
  const ProductCard({super.key, required this.product, required this.section});

  final MenuProduct product;
  final String section;

  @override
  ConsumerState<ProductCard> createState() => _ProductCardState();
}

class _ProductCardState extends ConsumerState<ProductCard> {
  final _addKey = GlobalKey();

  @override
  Widget build(BuildContext context) {
    final product = widget.product;
    final section = widget.section;
    final heroTag = '$section-${product.id}';
    return FoodCard(
      name: product.name,
      priceLabel: priceLabel(product),
      imageUrl: product.imageUrl,
      heroTag: heroTag,
      onTap: () => openProduct(context, product, heroTag: heroTag),
      addButtonKey: _addKey,
      onAdd: () =>
          quickAdd(context, ref, product, flyFrom: _addKey.currentContext),
      addTooltip: product.hasChoices
          ? 'Choose a size of ${product.name}'
          : 'Add ${product.name} to cart',
    );
  }
}

/// A grid of product cards: 2 columns, or 1 when the text is very large. Each card's height is
/// worked out from the text size, so nothing overflows at large font settings.
class SliverProductGrid extends StatelessWidget {
  const SliverProductGrid({
    super.key,
    required this.products,
    required this.section,
    this.animate = false,
    this.firstIndex = 0,
  });

  final List<MenuProduct> products;
  final String section;

  /// Fade the first few cards in (first load only).
  final bool animate;

  /// Position of the first card on the screen, for the stagger.
  final int firstIndex;

  static const _gap = 12.0;

  @override
  Widget build(BuildContext context) {
    final scaler = MediaQuery.textScalerOf(context);
    final columns = scaler.scale(1) > 1.5 ? 1 : 2;
    return SliverPadding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screen),
      sliver: SliverLayoutBuilder(
        builder: (context, constraints) {
          final width =
              (constraints.crossAxisExtent - _gap * (columns - 1)) / columns;
          // Photo (4:3) + name (2 lines) + price row (48) + padding.
          final height =
              width * 3 / 4 +
              10 +
              scaler.scale(AppTextSizes.body) * 1.4 * 2 +
              4 +
              48 +
              10;
          return SliverGrid(
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: columns,
              mainAxisSpacing: _gap,
              crossAxisSpacing: _gap,
              mainAxisExtent: height,
            ),
            delegate: SliverChildBuilderDelegate(
              (context, i) => FadeSlideIn(
                index: firstIndex + i,
                animate: animate,
                child: ProductCard(product: products[i], section: section),
              ),
              childCount: products.length,
            ),
          );
        },
      ),
    );
  }
}
