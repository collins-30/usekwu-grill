import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:usekwu_grill/core/widgets/food_card.dart';
import 'package:usekwu_grill/features/cart/application/cart_controller.dart';
import 'package:usekwu_grill/features/menu/domain/menu.dart';
import 'package:usekwu_grill/features/menu/presentation/product_card.dart';
import 'package:usekwu_grill/features/menu/presentation/product_page.dart';

import '../support/fakes.dart';

Widget _card(MenuProduct product) => Scaffold(
  body: Center(
    child: SizedBox(
      width: 180,
      height: 290,
      child: ProductCard(product: product, section: 'test'),
    ),
  ),
);

void main() {
  testWidgets('FoodCard shows name and price; no "+" without onAdd', (
    tester,
  ) async {
    final c = await signedInContainer();
    await pumpApp(
      tester,
      c,
      Scaffold(
        body: SizedBox(
          width: 180,
          height: 290,
          child: FoodCard(
            name: 'Suya',
            priceLabel: '₦2,000',
            imageUrl: null,
            onTap: () {},
          ),
        ),
      ),
    );
    expect(find.text('Suya'), findsOneWidget);
    expect(find.text('₦2,000'), findsOneWidget);
    expect(find.byType(AddButton), findsNothing);
  });

  testWidgets('"+" on a one-size dish adds it straight to the cart', (
    tester,
  ) async {
    final c = await signedInContainer();
    await pumpApp(tester, c, _card(jollof));

    expect(find.text('₦2,500'), findsOneWidget);
    await tester.tap(find.byTooltip('Add Jollof Rice to cart'));
    await tester.pump();

    final items = c.read(cartProvider);
    expect(items, hasLength(1));
    expect(items.single.variantId, 'jollof-r');
    expect(items.single.quantity, 1);
    expect(items.single.addOns, isEmpty, reason: 'no extras nobody chose');
    expect(find.text('1 × Jollof Rice added to your cart'), findsOneWidget);
    expect(find.text('View cart'), findsOneWidget);
    expect(find.byType(ProductPage), findsNothing);
  });

  testWidgets('"+" on a dish with several sizes opens the page to choose', (
    tester,
  ) async {
    final c = await signedInContainer();
    await pumpApp(tester, c, _card(chicken));

    expect(find.text('from ₦3,000'), findsOneWidget);
    await tester.tap(find.byTooltip('Choose a size of Grilled Chicken'));
    await tester.pumpAndSettle();

    expect(find.byType(ProductPage), findsOneWidget);
    expect(find.text('Choose a size'), findsOneWidget);
    expect(c.read(cartProvider), isEmpty, reason: 'no size picked for them');
  });

  testWidgets('a full cart says so instead of adding', (tester) async {
    final c = await signedInContainer();
    await pumpApp(tester, c, _card(jollof));
    final cart = c.read(cartProvider.notifier);
    // Fill the cart with other dishes, up to the line limit.
    for (var i = 0; i < maxCartLines; i++) {
      final ok = cart.add(
        productId: 'other-$i',
        productName: 'Other $i',
        variantId: 'other-$i-r',
        variantName: 'Regular',
        unitPriceKobo: 100000,
        addOns: const [],
        quantity: 1,
      );
      expect(ok, isTrue);
    }
    final before = c.read(cartCountProvider);

    await tester.tap(find.byTooltip('Add Jollof Rice to cart'));
    await tester.pump();

    expect(c.read(cartCountProvider), before);
    expect(
      find.text('Your cart is full. Check out or remove something first.'),
      findsOneWidget,
    );
  });
}
