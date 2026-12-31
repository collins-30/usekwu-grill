// Test doubles: the app's real screens, fed from memory instead of the network and Firebase.
import 'package:dio/dio.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:usekwu_grill/core/firebase/firebase_providers.dart';
import 'package:usekwu_grill/core/storage/preferences.dart';
import 'package:usekwu_grill/core/theme/app_theme.dart';
import 'package:usekwu_grill/features/addresses/data/address_repository.dart';
import 'package:usekwu_grill/features/addresses/domain/address.dart';
import 'package:usekwu_grill/features/auth/data/auth_repository.dart';
import 'package:usekwu_grill/features/menu/data/menu_repository.dart';
import 'package:usekwu_grill/features/menu/domain/menu.dart';
import 'package:usekwu_grill/features/orders/data/orders_repository.dart';
import 'package:usekwu_grill/features/orders/domain/order.dart';
import 'package:usekwu_grill/features/profile/data/profile_repository.dart';
import 'package:usekwu_grill/features/profile/domain/profile.dart';

const jollof = MenuProduct(
  id: 'jollof',
  name: 'Jollof Rice',
  description: 'Smoky party jollof',
  imageUrl: null,
  variants: [MenuOption(id: 'jollof-r', name: 'Regular', priceKobo: 250000)],
  addOns: [MenuOption(id: 'plantain', name: 'Plantain', priceKobo: 60000)],
);

const chicken = MenuProduct(
  id: 'chicken',
  name: 'Grilled Chicken',
  description: null,
  imageUrl: null,
  variants: [
    MenuOption(id: 'chicken-q', name: 'Quarter', priceKobo: 300000),
    MenuOption(id: 'chicken-h', name: 'Half', priceKobo: 550000),
  ],
  addOns: [],
);

const testMenu = Menu([
  MenuCategory(
    id: 'mains',
    name: 'Mains',
    description: null,
    products: [jollof, chicken],
  ),
]);

final testZone = DeliveryZone.fromJson({
  'id': 'woji',
  'name': 'Woji',
  'feeKobo': 150000,
  'isActive': true,
});

final testAddress = Address.fromJson({
  'id': 'a1',
  'label': 'Home',
  'addressLine': '12 Woji Road',
  'landmark': 'Opposite the big church',
  'isDefault': true,
  'deliveryZone': {'id': 'woji', 'name': 'Woji', 'feeKobo': 150000},
});

const testProfile = Profile(
  id: 'u1',
  email: 'ada@example.com',
  name: 'Ada Obi',
  phone: '+2348031234567',
  role: 'CUSTOMER',
);

/// An order as the API returns it; [items] are order lines in API JSON.
Order testOrder({
  int number = 7,
  String status = 'DELIVERED',
  List<Map<String, Object?>> items = const [],
}) => Order.fromJson({
  'id': 'order-$number',
  'number': number,
  'status': status,
  'deliveryZoneName': 'Woji',
  'deliveryAddress': '12 Woji Road',
  'deliveryLandmark': null,
  'contactPhone': '+2348031234567',
  'notes': null,
  'subtotalKobo': 500000,
  'deliveryFeeKobo': 150000,
  'totalKobo': 650000,
  'createdAt': '2026-12-20T12:00:00.000Z',
  'items': items,
});

class FakeMenuRepository extends MenuRepository {
  FakeMenuRepository(this.menu) : super(Dio());
  final Menu menu;
  @override
  Future<Menu> fetch() async => menu;
}

class FakeOrdersRepository extends OrdersRepository {
  FakeOrdersRepository(this.orders) : super(Dio());
  final List<Order> orders;
  @override
  Future<List<Order>> list() async => orders;
}

class FakeAddressRepository extends AddressRepository {
  FakeAddressRepository(this.addresses) : super(Dio());
  final List<Address> addresses;
  @override
  Future<List<Address>> list() async => addresses;
  @override
  Future<List<DeliveryZone>> zones() async => [testZone];
}

class FakeProfileRepository extends ProfileRepository {
  FakeProfileRepository(this.profile) : super(Dio());
  final Profile profile;
  final updates = <Map<String, String?>>[];
  @override
  Future<Profile> fetch() async => profile;
  @override
  Future<Profile> update(Map<String, String?> changes) async {
    updates.add(changes);
    return profile;
  }
}

/// Records sign-in and sign-up calls instead of talking to Firebase.
class FakeAuthRepository implements AuthRepository {
  final calls = <String>[];

  @override
  Future<void> signIn({
    required String email,
    required String password,
  }) async => calls.add('signIn $email');

  @override
  Future<void> signUp({
    required String email,
    required String password,
  }) async => calls.add('signUp $email');

  @override
  Future<void> sendPasswordReset(String email) async =>
      calls.add('reset $email');

  @override
  Future<void> signOut() async => calls.add('signOut');

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A signed-in customer with [menu], [orders] and [addresses], all from memory.
Future<ProviderContainer> signedInContainer({
  Menu menu = testMenu,
  List<Order> orders = const [],
  List<Address>? addresses,
  ProfileRepository? profileRepository,
  List<Override> extra = const [],
}) async {
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  final container = ProviderContainer(
    overrides: [
      sharedPreferencesProvider.overrideWithValue(prefs),
      currentUidProvider.overrideWithValue('u1'),
      authStateChangesProvider.overrideWith((ref) => Stream<User?>.value(null)),
      menuRepositoryProvider.overrideWithValue(FakeMenuRepository(menu)),
      ordersRepositoryProvider.overrideWithValue(FakeOrdersRepository(orders)),
      addressRepositoryProvider.overrideWithValue(
        FakeAddressRepository(addresses ?? [testAddress]),
      ),
      profileRepositoryProvider.overrideWithValue(
        profileRepository ?? FakeProfileRepository(testProfile),
      ),
      ...extra,
    ],
  );
  addTearDown(container.dispose);
  return container;
}

/// Pumps [home] in the app's theme. Animations are off (the phone's "Remove animations"
/// setting), so looping animations don't keep the test busy forever.
Future<void> pumpApp(
  WidgetTester tester,
  ProviderContainer container,
  Widget home, {
  double textScale = 1,
  bool disableAnimations = true,
}) async {
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: buildAppTheme(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            disableAnimations: disableAnimations,
            textScaler: TextScaler.linear(textScale),
          ),
          child: child!,
        ),
        home: home,
      ),
    ),
  );
  await tester.pump();
  await tester.pump();
}

/// Sets the test screen to [width] x [height] logical pixels.
void setScreen(WidgetTester tester, double width, double height) {
  tester.view.physicalSize = Size(width * 3, height * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
}
