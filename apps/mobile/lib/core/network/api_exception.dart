import 'package:dio/dio.dart';

/// An API failure with a message that is safe to show to the user.
///
/// The API answers errors as `{ error, message, details? }`, where `details`
/// is a list of `{ path, message }` for invalid input.
class ApiException implements Exception {
  const ApiException(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  static const unreachable =
      "Can't reach the Usekwu Grill server. Check your connection and try again.";
  static const unexpected = 'Something went wrong. Please try again.';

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
      final details = data['details'];
      if (details is List && details.isNotEmpty) {
        final first = details.first;
        if (first is Map && first['message'] is String) {
          return ApiException(first['message'] as String, statusCode: status);
        }
      }
      if (data['message'] is String) {
        return ApiException(data['message'] as String, statusCode: status);
      }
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
