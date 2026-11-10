import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../hrms_repository.dart';
import '../models.dart';

/// HTTP for the mobile API.
///
/// The server keeps one kind of session for web and phone alike: a signed
/// token in the `keka_session` cookie. The phone holds that token in the
/// Keychain / Keystore and presents it as the cookie on each request, so
/// every rule the web app enforces (expiry, sign-out-everywhere, a disabled
/// login) applies here unchanged. The `X-Boss-Client` header marks the call
/// as coming from the app; the server refuses mobile-API calls without it,
/// which keeps other websites from triggering them through a browser.
class ApiClient {
  ApiClient({required String baseUrl, this.token, http.Client? client, this.onUnauthorized})
      : baseUri = parseBaseUrl(baseUrl),
        _http = client ?? http.Client();

  static const apiPrefix = '/api/mobile/v1';
  static const sessionCookie = 'keka_session';
  static const pendingCookie = 'keka_2fa';
  static const clientHeader = 'X-Boss-Client';
  static const appVersion = '1.0.0';
  static const _timeout = Duration(seconds: 25);

  final Uri baseUri;
  final http.Client _http;

  /// The session token; null before sign-in.
  String? token;

  /// Called once when the server says the session is no longer valid.
  void Function()? onUnauthorized;

  /// Accepts "hr.acme.com", "https://hr.acme.com/" and the like.
  static Uri parseBaseUrl(String raw) {
    var s = raw.trim();
    if (s.isEmpty) throw const ApiException('Enter the server address.');
    if (!s.contains('://')) {
      // A bare host: local addresses are development servers, the rest are TLS.
      final local = s.startsWith('localhost') || s.startsWith('10.') || s.startsWith('192.168.') || s.startsWith('127.');
      s = '${local ? 'http' : 'https'}://$s';
    }
    final uri = Uri.tryParse(s);
    if (uri == null || uri.host.isEmpty || !(uri.scheme == 'http' || uri.scheme == 'https')) {
      throw const ApiException('That server address does not look right.');
    }
    return uri.replace(path: uri.path.endsWith('/') ? uri.path.substring(0, uri.path.length - 1) : uri.path, query: null, fragment: null);
  }

  Uri _uri(String path, [Map<String, String>? query]) {
    final full = path.startsWith('/api/') || path.startsWith('/files/') ? path : '$apiPrefix$path';
    return baseUri.replace(
      path: '${baseUri.path}$full',
      queryParameters: (query == null || query.isEmpty) ? null : query,
    );
  }

  /// Headers that authenticate a request, also used to load photos.
  Map<String, String> authHeaders({Map<String, String> extraCookies = const {}}) {
    final cookies = <String>[
      if (token != null) '$sessionCookie=$token',
      for (final e in extraCookies.entries) '${e.key}=${e.value}',
    ];
    return {
      clientHeader: 'boss-mobile/$appVersion (${Platform.operatingSystem})',
      'Accept': 'application/json',
      if (cookies.isNotEmpty) 'Cookie': cookies.join('; '),
    };
  }

  /// Absolute address of a server path such as an employee photo.
  Uri resolve(String pathOrUrl) =>
      pathOrUrl.startsWith('http') ? Uri.parse(pathOrUrl) : baseUri.replace(path: '${baseUri.path}$pathOrUrl');

  Future<Json> get(String path, {Map<String, String>? query}) =>
      _send(() => _http.get(_uri(path, query), headers: authHeaders()));

  Future<Json> post(String path, {Json? body, Map<String, String> extraCookies = const {}}) => _send(
        () => _http.post(
          _uri(path),
          headers: {...authHeaders(extraCookies: extraCookies), 'Content-Type': 'application/json'},
          body: jsonEncode(body ?? const {}),
        ),
      );

  /// A form with an optional file, for a punch that carries a selfie.
  Future<Json> postForm(String path, {required Map<String, String> fields, String? fileField, String? filePath}) {
    return _send(() async {
      final req = http.MultipartRequest('POST', _uri(path))
        ..headers.addAll(authHeaders())
        ..fields.addAll(fields);
      if (fileField != null && filePath != null) {
        req.files.add(await http.MultipartFile.fromPath(fileField, filePath));
      }
      return http.Response.fromStream(await _http.send(req));
    });
  }

  Future<Json> _send(Future<http.Response> Function() call) async {
    final http.Response res;
    try {
      res = await call().timeout(_timeout);
    } on TimeoutException {
      throw const ApiException('The server took too long to answer. Try again.', network: true);
    } on SocketException {
      throw const ApiException('Cannot reach the server. Check your connection.', network: true);
    } on HandshakeException {
      throw const ApiException('Could not make a secure connection to the server.', network: true);
    } on http.ClientException {
      throw const ApiException('Cannot reach the server. Check your connection.', network: true);
    }

    Json body = const {};
    if (res.bodyBytes.isNotEmpty) {
      try {
        final decoded = jsonDecode(utf8.decode(res.bodyBytes));
        if (decoded is Map) body = decoded.cast<String, dynamic>();
      } on FormatException {
        // Not JSON: an HTML error page from a proxy, or the wrong server.
        if (res.statusCode < 400) {
          throw ApiException('This server did not answer like BOSS HRMS. Check the address.', status: res.statusCode);
        }
      }
    }

    if (res.statusCode == 401 && token != null) {
      onUnauthorized?.call();
      throw ApiException(_message(body) ?? 'Your session has ended. Sign in again.', status: 401);
    }
    // A refused action still carries a result the screen should show.
    if (body['ok'] is bool) return body;
    if (res.statusCode >= 400) {
      throw ApiException(
        _message(body) ??
            (res.statusCode == 404
                ? 'This server does not have the mobile API yet. Update BOSS HRMS.'
                : 'The server could not do that (${res.statusCode}).'),
        status: res.statusCode,
      );
    }
    return body;
  }

  static String? _message(Json body) {
    final m = body['error'] ?? body['message'];
    return m is String && m.isNotEmpty ? m : null;
  }

  void close() => _http.close();
}
