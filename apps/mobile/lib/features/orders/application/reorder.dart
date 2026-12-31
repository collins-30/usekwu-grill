import '../../cart/application/cart_controller.dart';
import '../../cart/domain/cart_item.dart';
import '../../menu/domain/menu.dart';
import '../domain/order.dart';

/// Orders that can be shown under "Order again": ones that were paid and went ahead.
const reorderableStatuses = {
  'CONFIRMED',
  'PREPARING',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
};

/// Up to [limit] recent orders for "Order again" (orders arrive newest first).
List<Order> recentReorderable(List<Order> orders, {int limit = 5}) => orders
    .where((o) => reorderableStatuses.contains(o.status))
    .take(limit)
    .toList(growable: false);

/// What "Order again" did.
class ReorderResult {
  const ReorderResult({
    required this.addedPortions,
    required this.skipped,
    required this.cartFull,
  });

  /// Portions put in the cart.
  final int addedPortions;

  /// Things no longer on the menu, e.g. "Grilled Chicken (Large)" or "Extra Chips".
  final List<String> skipped;

  /// The cart filled up before everything was added.
  final bool cartFull;
}

/// Adds the lines of [order] to the cart again, matched to the CURRENT menu and at today's
/// prices. A line whose product or size is no longer on the menu is skipped; an add-on that is
/// gone is left off its line. Old prices are never used.
ReorderResult reorder(Order order, Menu menu, CartController cart) {
  final products = {
    for (final category in menu.categories)
      for (final product in category.products) product.id: product,
  };
  var added = 0;
  final skipped = <String>[];

  for (final line in order.items) {
    final product = products[line.productId];
    final size = product?.variants
        .where((v) => v.id == line.variantId)
        .firstOrNull;
    if (product == null || size == null) {
      skipped.add('${line.productName} (${line.variantName})');
      continue;
    }

    final addOns = <CartAddOn>[];
    for (final old in line.addOns) {
      final current = product.addOns.where((a) => a.id == old.id).firstOrNull;
      if (current == null) {
        skipped.add(old.name);
      } else {
        addOns.add(
          CartAddOn(
            id: current.id,
            name: current.name,
            priceKobo: current.priceKobo,
          ),
        );
      }
    }

    final ok = cart.add(
      productId: product.id,
      productName: product.name,
      variantId: size.id,
      variantName: size.name,
      unitPriceKobo: size.priceKobo,
      addOns: addOns,
      quantity: line.quantity,
    );
    if (!ok) {
      return ReorderResult(
        addedPortions: added,
        skipped: skipped,
        cartFull: true,
      );
    }
    added += line.quantity.clamp(1, maxQuantity);
  }
  return ReorderResult(addedPortions: added, skipped: skipped, cartFull: false);
}

/// The message to show after [reorder].
String reorderMessage(ReorderResult result) {
  final parts = <String>[];
  if (result.addedPortions > 0) {
    parts.add(
      result.addedPortions == 1
          ? 'Added 1 item to your cart at today\'s prices.'
          : 'Added ${result.addedPortions} items to your cart at today\'s prices.',
    );
  } else if (!result.cartFull) {
    parts.add('None of these items are on the menu right now.');
  }
  if (result.cartFull) {
    parts.add('Your cart is full. Check out or remove something first.');
  }
  if (result.skipped.isNotEmpty && result.addedPortions > 0) {
    parts.add('No longer available: ${result.skipped.join(', ')}.');
  }
  return parts.join(' ');
}
