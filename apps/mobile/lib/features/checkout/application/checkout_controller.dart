import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/network/api_exception.dart';
import '../../addresses/domain/address.dart';
import '../../cart/application/cart_controller.dart';
import '../../cart/application/cart_problems.dart';
import '../../cart/domain/cart_item.dart';
import '../../orders/data/orders_repository.dart';
import '../../orders/domain/order.dart';
import '../data/checkout_repository.dart';
import '../domain/quote.dart';

/// What happened when the customer tapped "Place order".
sealed class PlaceOrderOutcome {
  const PlaceOrderOutcome();
}

class OrderPlaced extends PlaceOrderOutcome {
  const OrderPlaced(this.order);
  final Order order;
}

/// SHOP-03: the total changed; the new quote is now shown and must be confirmed.
class PriceChangedOutcome extends PlaceOrderOutcome {
  const PriceChangedOutcome({
    required this.oldTotalKobo,
    required this.newQuote,
  });
  final int oldTotalKobo;
  final Quote newQuote;
}

/// SHOP-06: some cart lines can't be ordered; they are flagged in the cart.
class CartInvalidOutcome extends PlaceOrderOutcome {
  const CartInvalidOutcome(this.message);
  final String message;
}

/// SHOP-04: the address's area isn't served (any more); choose another address.
class ZoneUnavailableOutcome extends PlaceOrderOutcome {
  const ZoneUnavailableOutcome(this.message);
  final String message;
}

class OrderFailed extends PlaceOrderOutcome {
  const OrderFailed(this.message, {this.phoneRequired = false});
  final String message;
  final bool phoneRequired;
}

class CheckoutState {
  const CheckoutState({
    required this.idempotencyKey,
    this.address,
    this.quote,
    this.phone,
    this.notes = '',
    this.placing = false,
  });

  /// One key per checkout attempt, reused on every retry of that attempt.
  final String idempotencyKey;
  final Address? address;

  /// Null until an address is chosen.
  final AsyncValue<Quote>? quote;

  /// The number the rider will call (as typed or from the profile).
  final String? phone;
  final String notes;
  final bool placing;

  Quote? get currentQuote => quote?.value;
  bool get canPlaceOrder =>
      !placing &&
      address != null &&
      currentQuote != null &&
      quote is AsyncData &&
      (phone?.isNotEmpty ?? false);

  CheckoutState copyWith({
    Address? address,
    AsyncValue<Quote>? quote,
    String? phone,
    String? notes,
    bool? placing,
  }) => CheckoutState(
    idempotencyKey: idempotencyKey,
    address: address ?? this.address,
    quote: quote ?? this.quote,
    phone: phone ?? this.phone,
    notes: notes ?? this.notes,
    placing: placing ?? this.placing,
  );
}

/// Checkout logic, kept out of the widgets so it can be tested. A new controller (and
/// so a new Idempotency-Key) is created each time the checkout screen opens.
final checkoutControllerProvider =
    NotifierProvider.autoDispose<CheckoutController, CheckoutState>(
      CheckoutController.new,
    );

class CheckoutController extends Notifier<CheckoutState> {
  CheckoutRepository get _repo => ref.read(checkoutRepositoryProvider);
  List<CartItem> get _cart => ref.read(cartProvider);

  @override
  CheckoutState build() => CheckoutState(idempotencyKey: const Uuid().v4());

  void setPhone(String phone) => state = state.copyWith(phone: phone.trim());
  void setNotes(String notes) => state = state.copyWith(notes: notes);

  Future<void> selectAddress(Address address) async {
    state = state.copyWith(address: address);
    await refreshQuote();
  }

  /// Asks the server for the current prices of the cart.
  Future<void> refreshQuote() async {
    final address = state.address;
    if (address == null) return;
    final items = _cart;
    state = state.copyWith(quote: const AsyncLoading<Quote>());
    try {
      final quote = await _repo.quote(items: items, addressId: address.id);
      if (!ref.mounted) return;
      ref.read(cartProblemsProvider.notifier).clear();
      state = state.copyWith(quote: AsyncData(quote));
    } catch (error, stack) {
      if (!ref.mounted) return;
      final apiError = ApiException.from(error);
      if (apiError.code == ApiException.cartInvalid) {
        ref.read(cartProblemsProvider.notifier).setFromError(apiError, items);
      }
      state = state.copyWith(quote: AsyncError<Quote>(apiError, stack));
    }
  }

  Future<PlaceOrderOutcome> placeOrder() async {
    final address = state.address;
    final quote = state.currentQuote;
    final phone = state.phone;
    if (address == null || quote == null || phone == null || phone.isEmpty) {
      return const OrderFailed(
        'Choose an address and confirm your phone number first.',
      );
    }

    final items = _cart;
    state = state.copyWith(placing: true);
    try {
      final order = await _repo.placeOrder(
        items: items,
        addressId: address.id,
        contactPhone: phone,
        notes: state.notes,
        expectedTotalKobo: quote.totalKobo,
        idempotencyKey: state.idempotencyKey,
      );
      ref.read(cartProvider.notifier).clear();
      ref.read(cartProblemsProvider.notifier).clear();
      ref.invalidate(myOrdersProvider);
      return OrderPlaced(order);
    } catch (error) {
      final apiError = ApiException.from(error);
      switch (apiError.code) {
        case ApiException.priceChanged:
          final newQuote = _quoteFrom(apiError);
          if (newQuote != null && ref.mounted) {
            state = state.copyWith(quote: AsyncData(newQuote));
            return PriceChangedOutcome(
              oldTotalKobo: quote.totalKobo,
              newQuote: newQuote,
            );
          }
          await refreshQuote();
          return OrderFailed(apiError.message);
        case ApiException.cartInvalid:
          ref.read(cartProblemsProvider.notifier).setFromError(apiError, items);
          return CartInvalidOutcome(apiError.message);
        case ApiException.zoneUnavailable:
          return ZoneUnavailableOutcome(apiError.message);
        case ApiException.phoneRequired:
          return OrderFailed(apiError.message, phoneRequired: true);
        default:
          // Network trouble etc.: the same Idempotency-Key is reused on retry.
          return OrderFailed(apiError.message);
      }
    } finally {
      if (ref.mounted) state = state.copyWith(placing: false);
    }
  }

  static Quote? _quoteFrom(ApiException error) {
    final details = error.details;
    if (details is Map && details['quote'] is Map) {
      try {
        return Quote.fromJson(
          Map<String, dynamic>.from(details['quote'] as Map),
        );
      } catch (_) {
        return null;
      }
    }
    return null;
  }
}
