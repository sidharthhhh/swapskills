// ignore: avoid_web_libraries_in_flutter
import 'dart:html' as html;

/// Web implementation using localStorage.
Future<String?> read(String key) async {
  return html.window.localStorage[key];
}

Future<void> write(String key, String value) async {
  html.window.localStorage[key] = value;
}

Future<void> delete(String key) async {
  html.window.localStorage.remove(key);
}

Future<void> deleteAll() async {
  html.window.localStorage.clear();
}
