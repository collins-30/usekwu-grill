import 'package:flutter_test/flutter_test.dart';
import 'package:usekwu_grill/core/utils/money.dart';

void main() {
  test('formats kobo as naira with thousands separators', () {
    expect(formatNaira(0), '₦0');
    expect(formatNaira(50000), '₦500');
    expect(formatNaira(150000), '₦1,500');
    expect(formatNaira(1500000), '₦15,000');
    expect(formatNaira(123456700), '₦1,234,567');
  });

  test('shows kobo only when there are any', () {
    expect(formatNaira(150050), '₦1,500.50');
    expect(formatNaira(105), '₦1.05');
  });

  test('handles negative amounts', () {
    expect(formatNaira(-150000), '-₦1,500');
  });
}
