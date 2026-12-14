import 'package:flutter_test/flutter_test.dart';
import 'package:usekwu_grill/features/menu/domain/menu.dart';
import 'package:usekwu_grill/features/profile/domain/profile.dart';

void main() {
  test('parses GET /menu', () {
    final menu = Menu.fromJson({
      'categories': [
        {
          'id': 'c1',
          'name': 'Grills',
          'description': null,
          'products': [
            {
              'id': 'p1',
              'name': 'Beef Suya',
              'description': 'Spicy',
              'imageUrl': null,
              'variants': [
                {'id': 'v1', 'name': 'Small', 'priceKobo': 250000},
                {'id': 'v2', 'name': 'Large', 'priceKobo': 150000},
              ],
              'addOns': [
                {'id': 'a1', 'name': 'Extra onions', 'priceKobo': 20000},
              ],
            },
          ],
        },
      ],
    });

    expect(menu.isEmpty, isFalse);
    final product = menu.categories.single.products.single;
    expect(product.name, 'Beef Suya');
    expect(product.variants.map((v) => v.name), ['Small', 'Large']);
    expect(product.addOns.single.priceKobo, 20000);
    expect(product.fromPriceKobo, 150000);
    expect(product.hasChoices, isTrue);
  });

  test('an empty menu parses', () {
    expect(Menu.fromJson({'categories': <Object>[]}).isEmpty, isTrue);
  });

  test('parses GET /me', () {
    final profile = Profile.fromJson({
      'id': 'u1',
      'email': 'ada@example.com',
      'name': null,
      'phone': '+2348031234567',
      'role': 'CUSTOMER',
      'createdAt': '2026-12-14T10:00:00.000Z',
    });
    expect(profile.name, isNull);
    expect(profile.phone, '+2348031234567');
    expect(profile.role, 'CUSTOMER');
  });
}
