import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../domain/address.dart';

final addressRepositoryProvider = Provider<AddressRepository>(
  (ref) => AddressRepository(ref.watch(dioProvider)),
);

/// Active delivery areas with their current fees (set by the owner in the admin).
final deliveryZonesProvider = FutureProvider.autoDispose<List<DeliveryZone>>(
  (ref) => ref.watch(addressRepositoryProvider).zones(),
);

class AddressRepository {
  AddressRepository(this._dio);

  final Dio _dio;

  Future<List<DeliveryZone>> zones() => apiCall(() async {
    final response = await _dio.get<Map<String, dynamic>>('/delivery-zones');
    return (response.data!['zones'] as List<dynamic>)
        .map((z) => DeliveryZone.fromJson(z as Map<String, dynamic>))
        .toList(growable: false);
  });

  Future<List<Address>> list() => apiCall(() async {
    final response = await _dio.get<Map<String, dynamic>>('/me/addresses');
    return (response.data!['addresses'] as List<dynamic>)
        .map((a) => Address.fromJson(a as Map<String, dynamic>))
        .toList(growable: false);
  });

  Future<Address> create(AddressInput input) => apiCall(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/me/addresses',
      data: input.toJson(),
    );
    return Address.fromJson(response.data!['address'] as Map<String, dynamic>);
  });

  Future<Address> update(String id, AddressInput input) => apiCall(() async {
    final response = await _dio.patch<Map<String, dynamic>>(
      '/me/addresses/$id',
      data: input.toJson(),
    );
    return Address.fromJson(response.data!['address'] as Map<String, dynamic>);
  });

  Future<void> setDefault(String id) => apiCall(() async {
    await _dio.post<Map<String, dynamic>>('/me/addresses/$id/default');
  });

  Future<void> delete(String id) => apiCall(() async {
    await _dio.delete<void>('/me/addresses/$id');
  });
}
