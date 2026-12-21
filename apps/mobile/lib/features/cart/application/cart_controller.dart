import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/storage/preferences.dart';
import '../domain/cart_item.dart';

/// Same limit as the API.
const maxQuantity = 50;
const maxCartLines = 50;

final cartProvider = NotifierProvider<CartController, List<CartItem>>(
  CartController.new,
);

/// Number of portions in the cart, for the badge on the menu.
final cartCountProvider = Provider<int>(
  (ref) =>
      ref.watch(cartProvider).fold<int>(0, (sum, item) => sum + item.quantity),
);

/// Display-only subtotal from the prices seen on the menu.
final cartSubtotalProvider = Provider<int>(
  (ref) => ref
      .watch(cartProvider)
      .fold<int>(0, (sum, item) => sum + item.lineTotalKobo),
);

/// The cart, saved on the phone so it survives closing the app.
class CartController extends Notifier<List<CartItem>> {
  static const storageKey = 'cart.v1';

  @override
  List<CartItem> build() {
    final raw = ref.watch(sharedPreferencesProvider).getString(storageKey);
    if (raw == null) return const [];
    try {
      return (jsonDecode(raw) as List<dynamic>)
          .map((item) => CartItem.fromJson(item as Map<String, dynamic>))
          .toList(growable: false);
    } catch (_) {
      // A cart saved by an older app version that can't be read: start empty.
      return const [];
    }
  }

  void _save(List<CartItem> items) {
    state = List.unmodifiable(items);
    ref
        .read(sharedPreferencesProvider)
        .setString(
          storageKey,
          jsonEncode(items.map((item) => item.toJson()).toList()),
        );
  }

  /// Adds a line, merging it with an identical one (same product, size and add-ons).
  /// Returns false if the cart is full.
  bool add({
    required String productId,
    required String productName,
    required String variantId,
    required String variantName,
    required int unitPriceKobo,
    required List<CartAddOn> addOns,
    required int quantity,
  }) {
    final item = CartItem(
      id: const Uuid().v4(),
      productId: productId,
      productName: productName,
      variantId: variantId,
      variantName: variantName,
      unitPriceKobo: unitPriceKobo,
      addOns: List.unmodifiable(addOns),
      quantity: quantity.clamp(1, maxQuantity),
    );
    final index = state.indexWhere((i) => i.mergeKey == item.mergeKey);
    if (index >= 0) {
      final existing = state[index];
      final merged = existing.copyWith(
        quantity: (existing.quantity + item.quantity).clamp(1, maxQuantity),
      );
      _save([...state]..[index] = merged);
      return true;
    }
    if (state.length >= maxCartLines) return false;
    _save([...state, item]);
    return true;
  }

  /// Sets a line's quantity; 0 or less removes it.
  void setQuantity(String id, int quantity) {
    if (quantity <= 0) return remove(id);
    _save([
      for (final item in state)
        item.id == id
            ? item.copyWith(quantity: quantity.clamp(1, maxQuantity))
            : item,
    ]);
  }

  void remove(String id) =>
      _save(state.where((item) => item.id != id).toList());

  void clear() => _save(const []);
}
