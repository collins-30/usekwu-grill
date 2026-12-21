import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:usekwu_grill/core/network/api_exception.dart';
import 'package:usekwu_grill/core/storage/preferences.dart';
import 'package:usekwu_grill/features/addresses/domain/address.dart';
import 'package:usekwu_grill/features/cart/application/cart_controller.dart';
import 'package:usekwu_grill/features/cart/application/cart_problems.dart';
import 'package:usekwu_grill/features/cart/domain/cart_item.dart';
import 'package:usekwu_grill/features/checkout/application/checkout_controller.dart';
import 'package:usekwu_grill/features/checkout/data/checkout_repository.dart';
import 'package:usekwu_grill/features/checkout/domain/quote.dart';
import 'package:usekwu_grill/features/checkout/presentation/checkout_screen.dart';
import 'package:usekwu_grill/features/orders/domain/order.dart';

Map<String, dynamic> _quoteJson(int subtotalKobo, {int feeKobo = 150000}) => {
  'lines': [
    {
      'productName': 'Grilled Chicken',
      'variantName': 'Large',
      'addOns': <Object>[],
      'quantity': 1,
      'lineTotalKobo': subtotalKobo,
    },
  ],
  'subtotalKobo': subtotalKobo,
  'deliveryZone': {
    'id': 'zone-gra2',
    'name': 'GRA Phase 2',
    'feeKobo': feeKobo,
  },
  'deliveryFeeKobo': feeKobo,
  'totalKobo': subtotalKobo + feeKobo,
};

final _order = Order.fromJson({
  'id': 'order-1',
  'number': 123,
  'status': 'PENDING_PAYMENT',
  'deliveryZoneName': 'GRA Phase 2',
  'deliveryAddress': '12 Tombia Street',
  'deliveryLandmark': null,
  'contactPhone': '+2348030000000',
  'notes': null,
  'subtotalKobo': 700000,
  'deliveryFeeKobo': 150000,
  'totalKobo': 850000,
  'createdAt': '2026-12-19T12:00:00.000Z',
  'items': <Object>[],
});

const _address = Address(
  id: 'address-1',
  label: 'Home',
  addressLine: '12 Tombia Street',
  landmark: null,
  isDefault: true,
  zone: DeliveryZone(id: 'zone-gra2', name: 'GRA Phase 2', feeKobo: 150000),
);

/// Returns queued results (a value, or an error to throw) and records each call.
class _FakeCheckoutRepository extends CheckoutRepository {
  _FakeCheckoutRepository() : super(Dio());

  final quoteResults = <Object>[];
  final placeResults = <Object>[];
  final idempotencyKeys = <String>[];
  final expectedTotals = <int>[];

  Future<T> _next<T extends Object>(List<Object> results) async {
    final result = results.removeAt(0);
    if (result is T) return result;
    throw result;
  }

  @override
  Future<Quote> quote({
    required List<CartItem> items,
    required String addressId,
  }) => _next<Quote>(quoteResults);

  @override
  Future<Order> placeOrder({
    required List<CartItem> items,
    required String addressId,
    required String contactPhone,
    required String? notes,
    required int expectedTotalKobo,
    required String idempotencyKey,
  }) {
    idempotencyKeys.add(idempotencyKey);
    expectedTotals.add(expectedTotalKobo);
    return _next<Order>(placeResults);
  }
}

late _FakeCheckoutRepository _repo;

/// A container with two cart lines, an address chosen and a ₦8,500 quote loaded.
Future<ProviderContainer> _readyToPlace() async {
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  _repo = _FakeCheckoutRepository();
  final container = ProviderContainer(
    overrides: [
      sharedPreferencesProvider.overrideWithValue(prefs),
      checkoutRepositoryProvider.overrideWithValue(_repo),
    ],
  );
  addTearDown(container.dispose);
  // Keep the autoDispose checkout controller alive for the whole test.
  container.listen(checkoutControllerProvider, (_, _) {});

  final cart = container.read(cartProvider.notifier);
  for (final size in ['Large', 'Small']) {
    cart.add(
      productId: 'chicken',
      productName: 'Grilled Chicken',
      variantId: 'chicken-$size',
      variantName: size,
      unitPriceKobo: 700000,
      addOns: const [],
      quantity: 1,
    );
  }

  _repo.quoteResults.add(Quote.fromJson(_quoteJson(700000)));
  final checkout = container.read(checkoutControllerProvider.notifier);
  await checkout.selectAddress(_address);
  checkout.setPhone('+2348030000000');
  return container;
}

void main() {
  test('success clears the cart and sends the quoted total', () async {
    final c = await _readyToPlace();
    _repo.placeResults.add(_order);

    final outcome = await c
        .read(checkoutControllerProvider.notifier)
        .placeOrder();

    expect(outcome, isA<OrderPlaced>());
    expect((outcome as OrderPlaced).order.number, 123);
    expect(_repo.expectedTotals, [850000]);
    expect(c.read(cartProvider), isEmpty);
  });

  test('a failed attempt is retried with the same Idempotency-Key', () async {
    final c = await _readyToPlace();
    _repo.placeResults
      ..add(const ApiException(ApiException.unreachable))
      ..add(_order);
    final checkout = c.read(checkoutControllerProvider.notifier);

    final first = await checkout.placeOrder();
    expect(first, isA<OrderFailed>());
    expect(
      c.read(cartProvider),
      hasLength(2),
      reason: 'cart kept after a failure',
    );
    expect(c.read(checkoutControllerProvider).placing, isFalse);

    expect(await checkout.placeOrder(), isA<OrderPlaced>());
    expect(_repo.idempotencyKeys, hasLength(2));
    expect(_repo.idempotencyKeys.first, _repo.idempotencyKeys.last);
    expect(
      _repo.idempotencyKeys.first,
      matches(RegExp(r'^[A-Za-z0-9_-]{8,100}$')),
    );
  });

  test(
    'SHOP-03: PRICE_CHANGED shows the new total and needs a second tap',
    () async {
      final c = await _readyToPlace();
      _repo.placeResults
        ..add(
          ApiException(
            'Prices have changed',
            statusCode: 409,
            code: ApiException.priceChanged,
            details: {'quote': _quoteJson(800000)},
          ),
        )
        ..add(_order);
      final checkout = c.read(checkoutControllerProvider.notifier);

      final outcome = await checkout.placeOrder();

      expect(outcome, isA<PriceChangedOutcome>());
      outcome as PriceChangedOutcome;
      expect(outcome.oldTotalKobo, 850000);
      expect(outcome.newQuote.totalKobo, 950000);
      expect(
        c.read(checkoutControllerProvider).currentQuote!.totalKobo,
        950000,
      );
      expect(c.read(cartProvider), hasLength(2), reason: 'nothing ordered yet');

      // Confirming sends the NEW total, with the same key.
      expect(await checkout.placeOrder(), isA<OrderPlaced>());
      expect(_repo.expectedTotals, [850000, 950000]);
      expect(_repo.idempotencyKeys.toSet(), hasLength(1));
    },
  );

  test(
    'SHOP-06: CART_INVALID flags the problem items and keeps the cart',
    () async {
      final c = await _readyToPlace();
      _repo.placeResults.add(
        const ApiException(
          '1 item in your cart needs attention',
          statusCode: 422,
          code: ApiException.cartInvalid,
          details: [
            {'index': 1, 'message': 'Grilled Chicken (Small) is sold out'},
          ],
        ),
      );

      final outcome = await c
          .read(checkoutControllerProvider.notifier)
          .placeOrder();

      expect(outcome, isA<CartInvalidOutcome>());
      final cart = c.read(cartProvider);
      expect(cart, hasLength(2));
      expect(c.read(cartProblemsProvider), {
        cart[1].id: 'Grilled Chicken (Small) is sold out',
      });
    },
  );

  test(
    'CART_INVALID from the quote flags items too; a good quote clears them',
    () async {
      final c = await _readyToPlace();
      final checkout = c.read(checkoutControllerProvider.notifier);
      _repo.quoteResults
        ..add(
          const ApiException(
            'Grilled Chicken is unavailable',
            statusCode: 422,
            code: ApiException.cartInvalid,
            details: [
              {'index': 0, 'message': 'Grilled Chicken is unavailable'},
            ],
          ),
        )
        ..add(Quote.fromJson(_quoteJson(700000)));

      await checkout.refreshQuote();
      expect(
        c.read(checkoutControllerProvider).quote,
        isA<AsyncError<Quote>>(),
      );
      expect(c.read(checkoutControllerProvider).canPlaceOrder, isFalse);
      expect(c.read(cartProblemsProvider), hasLength(1));

      await checkout.refreshQuote();
      expect(c.read(checkoutControllerProvider).canPlaceOrder, isTrue);
      expect(c.read(cartProblemsProvider), isEmpty);
    },
  );

  test('SHOP-04: ZONE_UNAVAILABLE asks for another address', () async {
    final c = await _readyToPlace();
    _repo.placeResults.add(
      const ApiException(
        "We don't deliver to that area at the moment.",
        statusCode: 422,
        code: ApiException.zoneUnavailable,
      ),
    );

    final outcome = await c
        .read(checkoutControllerProvider.notifier)
        .placeOrder();

    expect(outcome, isA<ZoneUnavailableOutcome>());
    expect(c.read(cartProvider), hasLength(2));
  });

  test('PHONE_REQUIRED is reported so the phone can be edited', () async {
    final c = await _readyToPlace();
    _repo.placeResults.add(
      const ApiException(
        'Add a phone number',
        statusCode: 400,
        code: ApiException.phoneRequired,
      ),
    );

    final outcome = await c
        .read(checkoutControllerProvider.notifier)
        .placeOrder();

    expect(outcome, isA<OrderFailed>());
    expect((outcome as OrderFailed).phoneRequired, isTrue);
  });

  testWidgets('price-changed dialog shows both totals and returns the choice', (
    tester,
  ) async {
    bool? choice;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => TextButton(
            onPressed: () async {
              choice = await showDialog<bool>(
                context: context,
                builder: (_) => PriceChangedDialog(
                  oldTotalKobo: 850000,
                  newQuote: Quote.fromJson(_quoteJson(800000)),
                ),
              );
            },
            child: const Text('open'),
          ),
        ),
      ),
    );

    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(find.textContaining('₦9,500'), findsWidgets);
    expect(find.textContaining('₦8,500'), findsOneWidget);

    await tester.tap(find.text('Review order'));
    await tester.pumpAndSettle();
    expect(choice, isFalse);

    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('Place order at'));
    await tester.pumpAndSettle();
    expect(choice, isTrue);
  });
}
