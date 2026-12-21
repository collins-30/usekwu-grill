import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/firebase/firebase_providers.dart';
import '../data/address_repository.dart';
import '../domain/address.dart';

final addressesProvider =
    AsyncNotifierProvider<AddressesController, List<Address>>(
      AddressesController.new,
    );

/// The signed-in customer's saved addresses (default first).
class AddressesController extends AsyncNotifier<List<Address>> {
  AddressRepository get _repo => ref.read(addressRepositoryProvider);

  @override
  Future<List<Address>> build() async {
    final uid = ref.watch(currentUidProvider);
    if (uid == null) return const [];
    return ref.read(addressRepositoryProvider).list();
  }

  Future<void> _reload() async {
    state = AsyncData(await _repo.list());
  }

  Future<Address> create(AddressInput input) async {
    final address = await _repo.create(input);
    await _reload();
    return address;
  }

  Future<Address> save(String id, AddressInput input) async {
    final address = await _repo.update(id, input);
    await _reload();
    return address;
  }

  Future<void> setDefault(String id) async {
    await _repo.setDefault(id);
    await _reload();
  }

  Future<void> delete(String id) async {
    await _repo.delete(id);
    await _reload();
  }
}
