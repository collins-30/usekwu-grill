import 'package:dio/dio.dart';

import '../config/brand.dart';

/// An API failure with a message that is safe to show to the user.
///
/// The API answers errors as `{ error, message, code?, details? }`:
/// - `code` is a stable reason to act on (e.g. `PRICE_CHANGED`, `CART_INVALID`);
/// - for invalid input (400 without a code) `details` is a list of `{ path, message }`.
class ApiException implements Exception {
  const ApiException(this.message, {this.statusCode, this.code, this.details});

  final String message;
  final int? statusCode;

  /// Machine-readable reason from the API, if any.
  final String? code;

  /// Raw `details` from the API: its shape depends on [code].
  final Object? details;

  static const unreachable =
      "Can't reach the ${Brand.name} server. Check your connection and try again.";
  static const unexpected = 'Something went wrong. Please try again.';

  // Codes the app handles specially (see the API README).
  static const priceChanged = 'PRICE_CHANGED';
  static const cartInvalid = 'CART_INVALID';
  static const zoneUnavailable = 'ZONE_UNAVAILABLE';
  static const phoneRequired = 'PHONE_REQUIRED';

  /// True when the request never got an answer, so retrying may help.
  bool get isNetworkError => statusCode == null && code == null;

  factory ApiException.from(Object error) {
    if (error is ApiException) return error;
    if (error is! DioException) return const ApiException(unexpected);

    switch (error.type) {
      case DioExceptionType.connectionError:
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        return const ApiException(unreachable);
      default:
        break;
    }

    final status = error.response?.statusCode;
    final data = error.response?.data;
    if (data is Map) {
      final code = data['code'] is String ? data['code'] as String : null;
      final details = data['details'];
      final message = data['message'] is String
          ? data['message'] as String
          : null;

      if (code != null) {
        return ApiException(
          message ?? unexpected,
          statusCode: status,
          code: code,
          details: details,
        );
      }
      // Validation errors: the first field problem is the most useful message.
      if (details is List && details.isNotEmpty) {
        final first = details.first;
        if (first is Map && first['message'] is String) {
          return ApiException(
            first['message'] as String,
            statusCode: status,
            details: details,
          );
        }
      }
      if (message != null) return ApiException(message, statusCode: status);
    }
    if (status == 401) {
      return const ApiException(
        'Your session has expired. Please sign in again.',
        statusCode: 401,
      );
    }
    return ApiException(unexpected, statusCode: status);
  }

  @override
  String toString() => message;
}
