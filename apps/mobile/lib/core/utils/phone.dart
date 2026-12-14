// Mirrors the API's check (services/api/src/lib/phone.ts) so mistakes show up
// before saving. The API still validates and stores the number as +234...
final _nigerianMobile = RegExp(r'^(?:\+?234|0)?([789][01]\d{8})$');
final _separators = RegExp(r'[\s\-().]');

const invalidPhoneMessage =
    'Enter a valid Nigerian mobile number, e.g. 0803 123 4567';

bool isValidNigerianPhone(String input) =>
    _nigerianMobile.hasMatch(input.replaceAll(_separators, ''));

/// Form validator: an empty value is allowed (the phone number is optional).
String? validateOptionalPhone(String? value) {
  final text = value?.trim() ?? '';
  if (text.isEmpty) return null;
  return isValidNigerianPhone(text) ? null : invalidPhoneMessage;
}
