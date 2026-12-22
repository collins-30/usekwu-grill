import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../domain/payment.dart';

final paymentsRepositoryProvider = Provider<PaymentsRepository>(
  (ref) => PaymentsRepository(ref.watch(dioProvider)),
);

/// Payment API calls. Failures are thrown as `ApiException`.
class PaymentsRepository {
  PaymentsRepository(this._dio);

  final Dio _dio;

  /// Starts (or resumes) a Monnify card checkout for the order.
  Future<CardCheckout> startCard(String orderId) => apiCall(() async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/orders/$orderId/payments/card',
      data: const <String, Object>{},
    );
    return CardCheckout.fromJson(response.data!);
  });

  /// The customer chose bank transfer: where to send the money.
  Future<TransferInstructions> chooseTransfer(String orderId) =>
      apiCall(() async {
        final response = await _dio.post<Map<String, dynamic>>(
          '/orders/$orderId/payments/transfer',
          data: const <String, Object>{},
        );
        return TransferInstructions.fromJson(response.data!);
      });

  /// Asks the server (which asks Monnify) whether the order is paid.
  Future<PaymentStatus> status(String orderId) => apiCall(() async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/orders/$orderId/payment-status',
    );
    return PaymentStatus.fromJson(response.data!);
  });
}

/// Waits between payment checks while the customer looks at the result screen:
/// about a minute in all. Tests override it with zero delays.
final paymentPollDelaysProvider = Provider<List<Duration>>(
  (ref) => const [
    Duration.zero,
    Duration(seconds: 2),
    Duration(seconds: 3),
    Duration(seconds: 5),
    Duration(seconds: 8),
    Duration(seconds: 12),
    Duration(seconds: 15),
    Duration(seconds: 20),
  ],
);
