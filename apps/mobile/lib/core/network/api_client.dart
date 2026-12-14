import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/app_config.dart';
import '../firebase/firebase_providers.dart';
import 'api_exception.dart';

/// Dio client for the Usekwu Grill API. Adds the signed-in user's Firebase ID
/// token as a bearer token (the SDK refreshes it automatically when it expires).
final dioProvider = Provider<Dio>((ref) {
  final auth = ref.watch(firebaseAuthProvider);
  final dio = Dio(
    BaseOptions(
      baseUrl: AppConfig.apiBaseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 20),
      contentType: Headers.jsonContentType,
      responseType: ResponseType.json,
    ),
  );

  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) async {
        final user = auth.currentUser;
        if (user != null) {
          try {
            final token = await user.getIdToken();
            if (token != null) {
              options.headers['Authorization'] = 'Bearer $token';
            }
          } catch (error) {
            return handler.reject(
              DioException(requestOptions: options, error: error),
            );
          }
        }
        handler.next(options);
      },
    ),
  );

  return dio;
});

/// Runs an API call and turns any failure into an [ApiException] with a
/// message that can be shown to the user.
Future<T> apiCall<T>(Future<T> Function() call) async {
  try {
    return await call();
  } on ApiException {
    rethrow;
  } catch (error) {
    throw ApiException.from(error);
  }
}
