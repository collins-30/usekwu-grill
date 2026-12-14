/// The signed-in user's profile, as returned by `GET /me`.
class Profile {
  const Profile({
    required this.id,
    required this.email,
    required this.name,
    required this.phone,
    required this.role,
  });

  final String id;
  final String? email;
  final String? name;

  /// Stored by the API in E.164 form, e.g. +2348031234567.
  final String? phone;
  final String role;

  factory Profile.fromJson(Map<String, dynamic> json) => Profile(
    id: json['id'] as String,
    email: json['email'] as String?,
    name: json['name'] as String?,
    phone: json['phone'] as String?,
    role: json['role'] as String,
  );
}
