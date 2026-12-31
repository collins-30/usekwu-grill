import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:usekwu_grill/features/cart/application/cart_controller.dart';
import 'package:usekwu_grill/features/home/home_shell.dart';

import '../support/fakes.dart';

void _add(
  ProviderContainer container, {
  String variantId = 'jollof-r',
  int quantity = 1,
}) => container
    .read(cartProvider.notifier)
    .add(
      productId: 'jollof',
      productName: 'Jollof Rice',
      variantId: variantId,
      variantName: 'Regular',
      unitPriceKobo: 250000,
      addOns: const [],
      quantity: quantity,
    );

void main() {
  testWidgets('the Cart tab badge counts portions and updates live', (
    tester,
  ) async {
    final c = await signedInContainer();
    await pumpApp(tester, c, const HomeShell());
    await tester.pumpAndSettle();

    // Empty cart: no badge, plain label.
    expect(find.bySemanticsLabel('Cart'), findsOneWidget);
    expect(
      find.descendant(of: find.byType(Badge), matching: find.text('0')),
      findsNothing,
    );

    _add(c, quantity: 2);
    _add(c, variantId: 'jollof-l');
    await tester.pumpAndSettle();

    expect(c.read(cartCountProvider), 3);
    expect(
      find.descendant(of: find.byType(Badge), matching: find.text('3')),
      findsOneWidget,
    );
    expect(find.bySemanticsLabel('Cart, 3 items'), findsOneWidget);
    // The cart bar above the tabs shows the same count.
    expect(find.textContaining('3 items'), findsWidgets);

    c.read(cartProvider.notifier).clear();
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('Cart'), findsOneWidget);
  });

  testWidgets('one portion reads "1 item"', (tester) async {
    final c = await signedInContainer();
    await pumpApp(tester, c, const HomeShell());
    _add(c);
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('Cart, 1 item'), findsOneWidget);
  });

  testWidgets('tapping a tab switches to it', (tester) async {
    final c = await signedInContainer();
    await pumpApp(tester, c, const HomeShell());
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Cart'));
    await tester.pumpAndSettle();
    expect(find.text('Your cart is empty.'), findsOneWidget);
  });
}
