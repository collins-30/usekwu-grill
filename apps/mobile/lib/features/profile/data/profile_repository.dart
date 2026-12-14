import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../domain/profile.dart';

final profileRepositoryProvider = Provider<ProfileRepository>(
  (ref) => ProfileRepository(ref.watch(dioProvider)),
);

class ProfileRepository {
  ProfileRepository(this._dio);

  final Dio _dio;

  Future<Profile> fetch() => apiCall(() async {
    final response = await _dio.get<Map<String, dynamic>>('/me');
    return Profile.fromJson(response.data!['user'] as Map<String, dynamic>);
  });

  /// Sends only the given fields; a null value clears that field.
  /// Allowed keys: `name`, `phone`.
  Future<Profile> update(Map<String, String?> changes) => apiCall(() async {
    final response = await _dio.patch<Map<String, dynamic>>(
      '/me',
      data: changes,
    );
    return Profile.fromJson(response.data!['user'] as Map<String, dynamic>);
  });
}
