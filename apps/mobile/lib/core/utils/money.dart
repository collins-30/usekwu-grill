/// Formats an amount in kobo as naira, e.g. 150000 -> "₦1,500", 150050 -> "₦1,500.50".
String formatNaira(int kobo) {
  final negative = kobo < 0;
  final abs = kobo.abs();
  final naira = abs ~/ 100;
  final rest = abs % 100;

  final digits = naira.toString();
  final grouped = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) grouped.write(',');
    grouped.write(digits[i]);
  }

  final decimals = rest == 0 ? '' : '.${rest.toString().padLeft(2, '0')}';
  return '${negative ? '-' : ''}₦$grouped$decimals';
}
