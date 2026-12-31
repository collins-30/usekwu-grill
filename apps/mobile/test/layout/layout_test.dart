// Every main screen at a small phone (360px) and a large one, with normal and large (1.3x)
// text: nothing may overflow. On the small phone at normal text, tap targets must be at
// least 48px and labelled for screen readers.
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:usekwu_grill/features/addresses/presentation/address_form_screen.dart';
import 'package:usekwu_grill/features/addresses/presentation/addresses_screen.dart';
import 'package:usekwu_grill/features/auth/presentation/auth_screen.dart';
import 'package:usekwu_grill/features/cart/application/cart_controller.dart';
import 'package:usekwu_grill/features/cart/domain/cart_item.dart';
import 'package:usekwu_grill/features/checkout/data/checkout_repository.dart';
import 'package:usekwu_grill/features/checkout/domain/quote.dart';
import 'package:usekwu_grill/features/checkout/presentation/checkout_screen.dart';
import 'package:usekwu_grill/features/home/home_shell.dart';
import 'package:usekwu_grill/features/home/home_tab.dart';
import 'package:usekwu_grill/features/menu/domain/menu.dart';
import 'package:usekwu_grill/features/menu/presentation/product_page.dart';
import 'package:usekwu_grill/features/menu/presentation/search_screen.dart';
import 'package:usekwu_grill/features/orders/presentation/order_detail_screen.dart';

import '../support/fakes.dart';

const _longName = MenuProduct(
  id: 'goat',
  name: 'Peppered Goat Meat Asun with Extra Spicy Sauce and Fried Plantain',
  description: 'Smoky grilled goat, chopped small and tossed in a hot pepper sauce with onions.',
  imageUrl: null,
  variants: [
    MenuOption(id: 'goat-s', name: 'Small plate', priceKobo: 450000),
    MenuOption(
      id: 'goat-l',
      name: 'Large plate for sharing',
      priceKobo: 1250000,
    ),
  ],
  addOns: [
    MenuOption(id: 'plantain', name: 'Fried plantain', priceKobo: 60000),
    MenuOption(id: 'egg', name: 'Boiled egg', priceKobo: 30000),
  ],
);

const _menu = Menu([
  MenuCategory(
    id: 'grills',
    name: 'Grills and Barbecue Specials',
    description: null,
    products: [jollof, chicken, _longName],
  ),
  MenuCategory(id: 'rice', name: 'Rice', description: null, products: [jollof]),
]);

final _order = testOrder(
  number: 1024,
  items: [
    {
      'productId': 'goat',
      'productName': _longName.name,
      'variantId': 'goat-l',
      'variantName': 'Large plate for sharing',
      'unitPriceKobo': 1250000,
      'addOns': [
        {'id': 'plantain', 'name': 'Fried plantain', 'priceKobo': 60000},
      ],
      'quantity': 12,
      'lineTotalKobo': 15720000,
    },
  ],
);

class _FakeCheckout extends CheckoutRepository {
  _FakeCheckout() : super(Dio());

  @override
  Future<Quote> quote({
    required List<CartItem> items,
    required String addressId,
  }) async => Quote.fromJson({
    'lines': [
      {
        'productName': _longName.name,
        'variantName': 'Large plate for sharing',
        'addOns': ['Fried plantain'],
        'quantity': 12,
        'lineTotalKobo': 15720000,
      },
    ],
    'subtotalKobo': 15720000,
    'deliveryFeeKobo': 150000,
    'totalKobo': 15870000,
    'deliveryZone': {'name': 'Woji'},
  });
}

void _fillCart(ProviderContainer c) {
  final cart = c.read(cartProvider.notifier);
  cart.add(
    productId: 'goat',
    productName: _longName.name,
    variantId: 'goat-l',
    variantName: 'Large plate for sharing',
    unitPriceKobo: 1250000,
    addOns: const [
      CartAddOn(id: 'plantain', name: 'Fried plantain', priceKobo: 60000),
    ],
    quantity: 12,
  );
  cart.add(
    productId: 'jollof',
    productName: 'Jollof Rice',
    variantId: 'jollof-r',
    variantName: 'Regular',
    unitPriceKobo: 250000,
    addOns: const [],
    quantity: 1,
  );
}

typedef _Setup = Future<void> Function(
  WidgetTester tester,
  ProviderContainer c,
);

class _Screen {
  const _Screen(this.name, this.build, {this.setup, this.cart = false});
  final String name;
  final Widget Function() build;
  final _Setup? setup;
  final bool cart;
}

Future<void> _tab(WidgetTester tester, ProviderContainer c, HomeTab tab) async {
  c.read(homeTabProvider.notifier).select(tab);
  await tester.pumpAndSettle();
}

final _screens = <_Screen>[
  _Screen('sign in', () => const AuthScreen()),
  _Screen(
    'sign up',
    () => const AuthScreen(),
    setup: (tester, c) async {
      final toggle = find.text('New here? Create an account');
      await tester.ensureVisible(toggle);
      await tester.tap(toggle);
      await tester.pumpAndSettle();
    },
  ),
  _Screen('home', () => const HomeShell(), cart: true),
  _Screen(
    'home scrolled to the end',
    () => const HomeShell(),
    cart: true,
    setup: (tester, c) async {
      await tester.fling(
        find.byType(CustomScrollView).first,
        const Offset(0, -3000),
        3000,
      );
      await tester.pumpAndSettle();
    },
  ),
  _Screen(
    'search with results',
    () => const HomeShell(),
    setup: (tester, c) async {
      await _tab(tester, c, HomeTab.search);
      await tester.enterText(
        find.descendant(
          of: find.byType(SearchScreen),
          matching: find.byType(TextField),
        ),
        'goat',
      );
      await tester.pumpAndSettle();
    },
  ),
  _Screen(
    'cart',
    () => const HomeShell(),
    cart: true,
    setup: (tester, c) => _tab(tester, c, HomeTab.cart),
  ),
  _Screen(
    'orders',
    () => const HomeShell(),
    setup: (tester, c) => _tab(tester, c, HomeTab.orders),
  ),
  _Screen(
    'profile',
    () => const HomeShell(),
    setup: (tester, c) => _tab(tester, c, HomeTab.profile),
  ),
  _Screen(
    'product with sizes and extras',
    () => const ProductPage(product: _longName),
  ),
  _Screen('product with one size', () => const ProductPage(product: jollof)),
  _Screen('checkout', () => const CheckoutScreen(), cart: true),
  _Screen('order detail', () => OrderDetailScreen(order: _order)),
  _Screen('addresses', () => const AddressesScreen()),
  _Screen('new address', () => const AddressFormScreen()),
];

const _sizes = <(String, double, double)>[
  ('360px', 360, 740),
  ('large phone', 430, 932),
];

void main() {
  for (final (sizeName, width, height) in _sizes) {
    for (final textScale in [1.0, 1.3]) {
      group('$sizeName, text ${textScale}x', () {
        for (final screen in _screens) {
          testWidgets('${screen.name} fits', (tester) async {
            setScreen(tester, width, height);
            final c = await signedInContainer(
              menu: _menu,
              orders: [_order],
              extra: [
                checkoutRepositoryProvider.overrideWithValue(_FakeCheckout()),
              ],
            );
            if (screen.cart) _fillCart(c);
            final semantics = tester.ensureSemantics();
            await pumpApp(tester, c, screen.build(), textScale: textScale);
            await tester.pumpAndSettle();
            await screen.setup?.call(tester, c);

            // An overflow is reported as an exception and fails the test.
            expect(tester.takeException(), isNull);

            if (width == 360 && textScale == 1.0) {
              await expectLater(
                tester,
                meetsGuideline(androidTapTargetGuideline),
              );
              await expectLater(
                tester,
                meetsGuideline(labeledTapTargetGuideline),
              );
            }
            semantics.dispose();
          });
        }
      });
    }
  }
}
