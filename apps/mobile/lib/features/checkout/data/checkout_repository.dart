import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../cart/domain/cart_item.dart';
import '../../orders/domain/order.dart';
import '../domain/quote.dart';

final checkoutRepositoryProvider = Provider<CheckoutRepository>(
  (ref) => CheckoutRepository(ref.watch(dioProvider)),
);

/// Checkout API calls. Failures are thrown as `ApiException` (with `code` for
/// PRICE_CHANGED, CART_INVALID, ZONE_UNAVAILABLE and PHONE_REQUIRED).
class CheckoutRepository {
  CheckoutRepository(this._dio);

  final Dio _dio;

  Future<Quote> quote({
    required List<CartItem> items,
    required String addressId,
  }) => apiCall(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/checkout/quote',
      data: {
        'items': items.map((i) => i.toApiJson()).toList(),
        'addressId': addressId,
      },
    );
    return Quote.fromJson(response.data!['quote'] as Map<String, dynamic>);
  });

  /// Places the order. [idempotencyKey] must stay the same when retrying the same
  /// attempt, so a lost response never creates a second order.
  Future<Order> placeOrder({
    required List<CartItem> items,
    required String addressId,
    required String contactPhone,
    required String? notes,
    required int expectedTotalKobo,
    required String idempotencyKey,
  }) => apiCall(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/orders',
      data: {
        'items': items.map((i) => i.toApiJson()).toList(),
        'addressId': addressId,
        'contactPhone': contactPhone,
        if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
        'expectedTotalKobo': expectedTotalKobo,
      },
      options: Options(headers: {'Idempotency-Key': idempotencyKey}),
    );
    return Order.fromJson(response.data!['order'] as Map<String, dynamic>);
  });
}
