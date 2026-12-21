import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:usekwu_grill/core/network/api_exception.dart';
import 'package:usekwu_grill/core/storage/preferences.dart';
import 'package:usekwu_grill/features/cart/application/cart_controller.dart';
import 'package:usekwu_grill/features/cart/application/cart_problems.dart';
import 'package:usekwu_grill/features/cart/domain/cart_item.dart';
import 'package:usekwu_grill/features/cart/presentation/cart_screen.dart';

const _extraChips = CartAddOn(
  id: 'addon-chips',
  name: 'Extra Chips',
  priceKobo: 50000,
);

Future<ProviderContainer> _container([
  Map<String, Object> saved = const {},
]) async {
  SharedPreferences.setMockInitialValues(saved);
  final prefs = await SharedPreferences.getInstance();
  final container = ProviderContainer(
    overrides: [sharedPreferencesProvider.overrideWithValue(prefs)],
  );
  addTearDown(container.dispose);
  return container;
}

bool _addChicken(
  ProviderContainer c, {
  String variantId = 'chicken-l',
  List<CartAddOn> addOns = const [],
  int quantity = 1,
}) => c
    .read(cartProvider.notifier)
    .add(
      productId: 'chicken',
      productName: 'Grilled Chicken',
      variantId: variantId,
      variantName: variantId == 'chicken-l' ? 'Large' : 'Small',
      unitPriceKobo: variantId == 'chicken-l' ? 700000 : 500000,
      addOns: addOns,
      quantity: quantity,
    );

void main() {
  group('cart provider', () {
    test(
      'starts empty and adds a line with add-ons priced per portion',
      () async {
        final c = await _container();
        expect(c.read(cartProvider), isEmpty);

        _addChicken(c, addOns: const [_extraChips], quantity: 2);

        final items = c.read(cartProvider);
        expect(items, hasLength(1));
        expect(items.single.quantity, 2);
        expect(c.read(cartCountProvider), 2);
        // (₦7,000 + ₦500) × 2
        expect(c.read(cartSubtotalProvider), 1500000);
      },
    );

    test(
      'merges identical lines but keeps different sizes or add-ons apart',
      () async {
        final c = await _container();
        _addChicken(c);
        _addChicken(c, quantity: 2);
        _addChicken(c, variantId: 'chicken-s');
        _addChicken(c, addOns: const [_extraChips]);

        final items = c.read(cartProvider);
        expect(items, hasLength(3));
        expect(items.first.quantity, 3);
        expect(c.read(cartCountProvider), 5);
      },
    );

    test('caps the quantity at the API limit', () async {
      final c = await _container();
      _addChicken(c, quantity: 45);
      _addChicken(c, quantity: 10);
      expect(c.read(cartProvider).single.quantity, maxQuantity);

      final id = c.read(cartProvider).single.id;
      c.read(cartProvider.notifier).setQuantity(id, 999);
      expect(c.read(cartProvider).single.quantity, maxQuantity);
    });

    test(
      'setQuantity to 0 removes the line; remove and clear empty it',
      () async {
        final c = await _container();
        _addChicken(c);
        _addChicken(c, variantId: 'chicken-s');
        final cart = c.read(cartProvider.notifier);

        cart.setQuantity(c.read(cartProvider).first.id, 0);
        expect(c.read(cartProvider), hasLength(1));

        cart.remove(c.read(cartProvider).single.id);
        expect(c.read(cartProvider), isEmpty);

        _addChicken(c);
        cart.clear();
        expect(c.read(cartProvider), isEmpty);
      },
    );

    test('is saved on the phone and restored on the next launch', () async {
      final first = await _container();
      _addChicken(first, addOns: const [_extraChips], quantity: 3);
      final prefs = first.read(sharedPreferencesProvider);
      final saved = prefs.getString(CartController.storageKey)!;

      final second = await _container({CartController.storageKey: saved});
      final restored = second.read(cartProvider).single;
      expect(restored.productName, 'Grilled Chicken');
      expect(restored.quantity, 3);
      expect(restored.addOns.single.name, 'Extra Chips');
    });

    test('starts empty if the saved cart cannot be read', () async {
      final c = await _container({CartController.storageKey: '{not json'});
      expect(c.read(cartProvider), isEmpty);
    });

    test('sends only ids and quantities to the API, never prices', () async {
      final c = await _container();
      _addChicken(c, addOns: const [_extraChips]);
      final json = c.read(cartProvider).single.toApiJson();
      expect(json, {
        'productId': 'chicken',
        'variantId': 'chicken-l',
        'addOnIds': ['addon-chips'],
        'quantity': 1,
      });
      expect(jsonEncode(json), isNot(contains('Kobo')));
    });
  });

  group('cart problems (CART_INVALID)', () {
    ApiException cartInvalid(List<Map<String, Object?>> lines) => ApiException(
      '1 item in your cart needs attention',
      statusCode: 422,
      code: ApiException.cartInvalid,
      details: lines,
    );

    test('maps problem lines to cart lines by index', () async {
      final c = await _container();
      _addChicken(c);
      _addChicken(c, variantId: 'chicken-s');
      final items = c.read(cartProvider);

      final count = c
          .read(cartProblemsProvider.notifier)
          .setFromError(
            cartInvalid([
              {'index': 1, 'message': 'Grilled Chicken (Small) is sold out'},
              {'index': 7, 'message': 'out of range is ignored'},
            ]),
            items,
          );

      expect(count, 1);
      expect(c.read(cartProblemsProvider), {
        items[1].id: 'Grilled Chicken (Small) is sold out',
      });
    });

    test('ignores errors that are not CART_INVALID', () async {
      final c = await _container();
      _addChicken(c);
      final error = ApiException(
        'Prices changed',
        code: ApiException.priceChanged,
      );
      expect(cartProblemsFromError(error, c.read(cartProvider)), isEmpty);
    });

    test('a flagged line is cleared once it is changed or removed', () async {
      final c = await _container();
      _addChicken(c);
      _addChicken(c, variantId: 'chicken-s');
      final items = c.read(cartProvider);
      final problems = c.read(cartProblemsProvider.notifier);
      problems.setFromError(
        cartInvalid([
          {'index': 0, 'message': 'A'},
          {'index': 1, 'message': 'B'},
        ]),
        items,
      );

      c.read(cartProvider.notifier).setQuantity(items[0].id, 2);
      expect(c.read(cartProblemsProvider).keys, [items[1].id]);

      c.read(cartProvider.notifier).remove(items[1].id);
      expect(c.read(cartProblemsProvider), isEmpty);
    });
  });

  testWidgets('cart screen highlights the items the server refused', (
    tester,
  ) async {
    final c = await _container();
    _addChicken(c);
    _addChicken(c, variantId: 'chicken-s');
    final items = c.read(cartProvider);
    c
        .read(cartProblemsProvider.notifier)
        .setFromError(
          ApiException(
            '1 item in your cart needs attention',
            statusCode: 422,
            code: ApiException.cartInvalid,
            details: [
              {'index': 1, 'message': 'Grilled Chicken (Small) is sold out'},
            ],
          ),
          items,
        );

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(home: CartScreen()),
      ),
    );

    expect(find.textContaining('An item needs attention'), findsOneWidget);
    expect(find.text('Grilled Chicken (Small) is sold out'), findsOneWidget);
    expect(find.byType(CartLineTile), findsNWidgets(2));
  });
}
