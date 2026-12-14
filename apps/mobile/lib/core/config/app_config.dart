/// Build-time configuration, passed with `--dart-define`.
///
///   flutter run --dart-define=API_BASE_URL=http://192.168.1.20:3000
///
/// The default reaches the API running on your computer from the Android
/// emulator (10.0.2.2 is the emulator's alias for the host's localhost).
class AppConfig {
  const AppConfig._();

  static const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000',
  );
}
