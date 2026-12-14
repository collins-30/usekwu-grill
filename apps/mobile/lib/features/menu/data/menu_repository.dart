import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../domain/menu.dart';

final menuRepositoryProvider = Provider<MenuRepository>(
  (ref) => MenuRepository(ref.watch(dioProvider)),
);

/// The menu as currently published. Pull to refresh re-fetches it, so changes
/// made in the admin dashboard show up straight away.
final menuProvider = FutureProvider<Menu>(
  (ref) => ref.watch(menuRepositoryProvider).fetch(),
);

class MenuRepository {
  MenuRepository(this._dio);

  final Dio _dio;

  Future<Menu> fetch() => apiCall(() async {
    final response = await _dio.get<Map<String, dynamic>>('/menu');
    return Menu.fromJson(response.data!);
  });
}
