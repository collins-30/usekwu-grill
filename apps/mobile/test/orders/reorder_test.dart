import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:usekwu_grill/features/cart/application/cart_controller.dart';
import 'package:usekwu_grill/features/orders/application/reorder.dart';
import 'package:usekwu_grill/features/orders/presentation/order_again_section.dart';

import '../support/fakes.dart';

Map<String, Object?> _line({
  required String productId,
  required String productName,
  required String variantId,
  required String variantName,
  int unitPriceKobo = 100000,
  int quantity = 1,
  List<Map<String, Object?>> addOns = const [],
}) => {
  'productId': productId,
  'productName': productName,
  'variantId': variantId,
  'variantName': variantName,
  'unitPriceKobo': unitPriceKobo,
  'addOns': addOns,
  'quantity': quantity,
  'lineTotalKobo': unitPriceKobo * quantity,
};

/// Jollof (still on the menu, old price ₦2,000, with Plantain), Zobo (gone) and a Chicken
/// size that was removed.
final _oldOrder = testOrder(
  items: [
    _line(
      productId: 'jollof',
      productName: 'Jollof Rice',
      variantId: 'jollof-r',
      variantName: 'Regular',
      unitPriceKobo: 200000,
      quantity: 2,
      addOns: [
        {'id': 'plantain', 'name': 'Plantain', 'priceKobo': 50000},
        {'id': 'coleslaw', 'name': 'Coleslaw', 'priceKobo': 30000},
      ],
    ),
    _line(
      productId: 'zobo',
      productName: 'Zobo',
      variantId: 'zobo-50',
      variantName: '50cl',
    ),
    _line(
      productId: 'chicken',
      productName: 'Grilled Chicken',
      variantId: 'chicken-full',
      variantName: 'Full',
    ),
  ],
);

void main() {
  test(
    'reorder uses today\'s menu and prices and skips what is gone',
    () async {
      final c = await signedInContainer();
      final result = reorder(
        _oldOrder,
        testMenu,
        c.read(cartProvider.notifier),
      );

      expect(result.addedPortions, 2);
      expect(result.cartFull, isFalse);
      expect(result.skipped, [
        'Coleslaw',
        'Zobo (50cl)',
        'Grilled Chicken (Full)',
      ]);

      final line = c.read(cartProvider).single;
      expect(line.productId, 'jollof');
      expect(line.quantity, 2);
      expect(line.unitPriceKobo, 250000, reason: 'today\'s price, not ₦2,000');
      expect(line.addOns.map((a) => (a.id, a.priceKobo)), [
        ('plantain', 60000),
      ]);

      expect(
        reorderMessage(result),
        'Added 2 items to your cart at today\'s prices. '
        'No longer available: Coleslaw, Zobo (50cl), Grilled Chicken (Full).',
      );
    },
  );

  test('nothing left on the menu: says so and adds nothing', () async {
    final c = await signedInContainer();
    final order = testOrder(
      items: [
        _line(
          productId: 'zobo',
          productName: 'Zobo',
          variantId: 'zobo-50',
          variantName: '50cl',
        ),
      ],
    );
    final result = reorder(order, testMenu, c.read(cartProvider.notifier));
    expect(c.read(cartProvider), isEmpty);
    expect(
      reorderMessage(result),
      'None of these items are on the menu right now.',
    );
  });

  test('only orders that went ahead are offered', () {
    final orders = [
      testOrder(number: 1, status: 'PENDING_PAYMENT'),
      testOrder(number: 2, status: 'CANCELLED'),
      testOrder(number: 3, status: 'DELIVERED'),
    ];
    expect(recentReorderable(orders).map((o) => o.number), [3]);
  });

  testWidgets('"Order again" on Home adds what is left and explains the rest', (
    tester,
  ) async {
    final c = await signedInContainer(orders: [_oldOrder]);
    await pumpApp(
      tester,
      c,
      const Scaffold(
        body: SingleChildScrollView(child: OrderAgainSection(menu: testMenu)),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Order again'), findsWidgets);
    expect(find.text('Order #7'), findsOneWidget);
    await tester.tap(find.widgetWithText(OutlinedButton, 'Order again'));
    await tester.pump();

    expect(c.read(cartCountProvider), 2);
    expect(
      find.text(
        'Added 2 items to your cart at today\'s prices. '
        'No longer available: Coleslaw, Zobo (50cl), Grilled Chicken (Full).',
      ),
      findsOneWidget,
    );
    expect(find.text('View cart'), findsOneWidget);
  });

  testWidgets('no past orders: the section is hidden', (tester) async {
    final c = await signedInContainer();
    await pumpApp(
      tester,
      c,
      const Scaffold(body: OrderAgainSection(menu: testMenu)),
    );
    await tester.pumpAndSettle();
    expect(find.text('Order again'), findsNothing);
  });
}
