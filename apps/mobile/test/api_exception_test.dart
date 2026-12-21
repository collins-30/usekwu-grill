import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:usekwu_grill/core/network/api_exception.dart';

DioException _response(int status, Object? data) {
  final options = RequestOptions(path: '/me');
  return DioException(
    requestOptions: options,
    type: DioExceptionType.badResponse,
    response: Response(requestOptions: options, statusCode: status, data: data),
  );
}

void main() {
  test('uses the field message from validation details', () {
    final error = ApiException.from(
      _response(400, {
        'error': 'Bad Request',
        'message': 'Invalid request',
        'details': [
          {'path': 'phone', 'message': 'Enter a valid Nigerian mobile number'},
        ],
      }),
    );
    expect(error.message, 'Enter a valid Nigerian mobile number');
    expect(error.statusCode, 400);
  });

  test('uses the API message when there are no details', () {
    final error = ApiException.from(
      _response(403, {
        'error': 'Forbidden',
        'message': 'You do not have permission to do this',
      }),
    );
    expect(error.message, 'You do not have permission to do this');
  });

  test('explains when the server cannot be reached', () {
    final error = ApiException.from(
      DioException(
        requestOptions: RequestOptions(path: '/menu'),
        type: DioExceptionType.connectionError,
      ),
    );
    expect(error.message, ApiException.unreachable);
  });

  test('falls back to a generic message', () {
    expect(
      ApiException.from(StateError('boom')).message,
      ApiException.unexpected,
    );
    expect(
      ApiException.from(_response(500, 'oops')).message,
      ApiException.unexpected,
    );
  });

  test('keeps the code and details of checkout errors', () {
    final error = ApiException.from(
      _response(409, {
        'error': 'Conflict',
        'message': 'Prices have changed. Please review your order.',
        'code': 'PRICE_CHANGED',
        'details': {
          'quote': {'totalKobo': 950000},
        },
      }),
    );
    expect(error.code, ApiException.priceChanged);
    expect(error.statusCode, 409);
    expect(error.message, 'Prices have changed. Please review your order.');
    expect((error.details as Map)['quote'], {'totalKobo': 950000});
  });

  test('uses the main message (not the first detail) for CART_INVALID', () {
    final error = ApiException.from(
      _response(422, {
        'error': 'Unprocessable Entity',
        'message': '2 items in your cart need attention',
        'code': 'CART_INVALID',
        'details': [
          {'index': 0, 'message': 'Grilled Chicken is unavailable'},
        ],
      }),
    );
    expect(error.code, ApiException.cartInvalid);
    expect(error.message, '2 items in your cart need attention');
    expect(error.details, isA<List<dynamic>>());
  });
}
