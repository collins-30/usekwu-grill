import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/firebase/firebase_providers.dart';
import '../../../core/network/api_client.dart';
import '../domain/order.dart';

final ordersRepositoryProvider = Provider<OrdersRepository>(
  (ref) => OrdersRepository(ref.watch(dioProvider)),
);

/// The signed-in customer's orders, newest first.
final myOrdersProvider = FutureProvider<List<Order>>((ref) {
  final uid = ref.watch(currentUidProvider);
  if (uid == null) return const [];
  return ref.watch(ordersRepositoryProvider).list();
});

class OrdersRepository {
  OrdersRepository(this._dio);

  final Dio _dio;

  Future<List<Order>> list() => apiCall(() async {
    final response = await _dio.get<Map<String, dynamic>>('/orders');
    return (response.data!['orders'] as List<dynamic>)
        .map((o) => Order.fromJson(o as Map<String, dynamic>))
        .toList(growable: false);
  });
}
