import 'package:flutter_test/flutter_test.dart';
import 'package:usekwu_grill/core/utils/phone.dart';

void main() {
  test('accepts the usual ways of writing a Nigerian mobile number', () {
    for (final phone in [
      '08031234567',
      '0803 123 4567',
      '0803-123-4567',
      '+2348031234567',
      '2348031234567',
      '(0803) 123 4567',
      '09061234567',
      '07011234567',
    ]) {
      expect(isValidNigerianPhone(phone), isTrue, reason: phone);
    }
  });

  test('rejects numbers that are not Nigerian mobiles', () {
    for (final phone in [
      '12345',
      '0803123456',
      '080312345678',
      '06031234567',
      '+4478031234567',
    ]) {
      expect(isValidNigerianPhone(phone), isFalse, reason: phone);
    }
  });

  test('the form validator allows an empty phone', () {
    expect(validateOptionalPhone(''), isNull);
    expect(validateOptionalPhone('   '), isNull);
    expect(validateOptionalPhone(null), isNull);
    expect(validateOptionalPhone('0803 123 4567'), isNull);
    expect(validateOptionalPhone('123'), invalidPhoneMessage);
  });
}
