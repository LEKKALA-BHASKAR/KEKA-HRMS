import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'models.dart';

/// A signed-in session on this phone.
@immutable
class Session {
  const Session({
    required this.baseUrl,
    required this.company,
    required this.email,
    required this.token,
    this.expiresAt,
    this.demo = false,
  });

  /// The demo session: no server, sample data.
  const Session.demo()
      : baseUrl = '',
        company = 'demo',
        email = 'rahul@demo.boss',
        token = '',
        expiresAt = null,
        demo = true;

  final String baseUrl;

  /// The company code (the tenant's subdomain).
  final String company;
  final String email;
  final String token;
  final DateTime? expiresAt;
  final bool demo;

  bool get expired => expiresAt != null && DateTime.now().isAfter(expiresAt!);
}

/// What the app remembers between launches.
///
/// The session token is a credential, so it lives in the Keychain (iOS) or
/// Keystore-backed storage (Android). Everything else here is a convenience
/// (the server address, the last email) and sits in ordinary preferences.
/// The password is never stored.
class SessionStore {
  SessionStore({FlutterSecureStorage? secure}) : _secure = secure ?? const FlutterSecureStorage();

  final FlutterSecureStorage _secure;

  static const _kToken = 'boss.session.token';
  static const _kBaseUrl = 'boss.baseUrl';
  static const _kCompany = 'boss.company';
  static const _kEmail = 'boss.email';
  static const _kExpires = 'boss.session.expiresAt';
  static const _kDemo = 'boss.session.demo';
  static const _kMe = 'boss.me';
  static const _kAppLock = 'boss.settings.appLock';
  static const _kConfirm = 'boss.settings.biometricConfirm';
  static const _kQueue = 'boss.offlinePunches';
  static const _kAssistant = 'boss.assistant.enabled';
  static const _kAssistantWake = 'boss.assistant.wakeByVoice';
  static const _kAssistantSpeaks = 'boss.assistant.spokenReplies';

  Future<Session?> readSession() async {
    final prefs = await SharedPreferences.getInstance();
    if (prefs.getBool(_kDemo) ?? false) return const Session.demo();
    final String? token;
    try {
      token = await _secure.read(key: _kToken);
    } catch (_) {
      // The keystore can be unreadable after a device restore; treat it as signed out.
      return null;
    }
    final baseUrl = prefs.getString(_kBaseUrl);
    if (token == null || token.isEmpty || baseUrl == null) return null;
    final expires = prefs.getInt(_kExpires);
    return Session(
      baseUrl: baseUrl,
      company: prefs.getString(_kCompany) ?? '',
      email: prefs.getString(_kEmail) ?? '',
      token: token,
      expiresAt: expires == null ? null : DateTime.fromMillisecondsSinceEpoch(expires),
    );
  }

  Future<void> saveSession(Session s, {Me? me}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kDemo, s.demo);
    if (s.demo) return;
    await _secure.write(key: _kToken, value: s.token);
    await prefs.setString(_kBaseUrl, s.baseUrl);
    await prefs.setString(_kCompany, s.company);
    await prefs.setString(_kEmail, s.email);
    if (s.expiresAt != null) {
      await prefs.setInt(_kExpires, s.expiresAt!.millisecondsSinceEpoch);
    } else {
      await prefs.remove(_kExpires);
    }
    if (me != null) await saveMe(me);
  }

  /// Forgets the session but keeps the server address, company and email so
  /// signing in again only needs the password.
  Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    try {
      await _secure.delete(key: _kToken);
    } catch (_) {
      // Nothing to delete.
    }
    await prefs.remove(_kExpires);
    await prefs.remove(_kDemo);
    await prefs.remove(_kMe);
  }

  /// The profile last seen, so the shell can draw before the network answers.
  Future<Me?> readMe() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kMe);
    if (raw == null) return null;
    try {
      return Me.fromJson((jsonDecode(raw) as Map).cast<String, dynamic>());
    } catch (_) {
      return null;
    }
  }

  Future<void> saveMe(Me me) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kMe, jsonEncode(me.toJson()));
  }

  /// What to pre-fill on the sign-in form.
  Future<({String? baseUrl, String? company, String? email})> lastSignIn() async {
    final prefs = await SharedPreferences.getInstance();
    return (
      baseUrl: prefs.getString(_kBaseUrl),
      company: prefs.getString(_kCompany),
      email: prefs.getString(_kEmail),
    );
  }

  // --- Settings ------------------------------------------------------------

  Future<bool> appLockEnabled() async => (await SharedPreferences.getInstance()).getBool(_kAppLock) ?? false;

  Future<void> setAppLock(bool on) async => (await SharedPreferences.getInstance()).setBool(_kAppLock, on);

  Future<bool> biometricConfirmEnabled() async =>
      (await SharedPreferences.getInstance()).getBool(_kConfirm) ?? false;

  Future<void> setBiometricConfirm(bool on) async =>
      (await SharedPreferences.getInstance()).setBool(_kConfirm, on);

  // --- The AI assistant -----------------------------------------------------
  // A choice about this phone, like the app lock: it stays when the person
  // signs out, and it is off until someone turns it on.

  Future<bool> assistantEnabled() async => (await SharedPreferences.getInstance()).getBool(_kAssistant) ?? false;

  Future<void> setAssistantEnabled(bool on) async => (await SharedPreferences.getInstance()).setBool(_kAssistant, on);

  /// Listening for the wake phrases while the app is open.
  Future<bool> assistantWakeByVoice() async =>
      (await SharedPreferences.getInstance()).getBool(_kAssistantWake) ?? false;

  Future<void> setAssistantWakeByVoice(bool on) async =>
      (await SharedPreferences.getInstance()).setBool(_kAssistantWake, on);

  /// Reading answers aloud. On unless switched off.
  Future<bool> assistantSpokenReplies() async =>
      (await SharedPreferences.getInstance()).getBool(_kAssistantSpeaks) ?? true;

  Future<void> setAssistantSpokenReplies(bool on) async =>
      (await SharedPreferences.getInstance()).setBool(_kAssistantSpeaks, on);

  // --- Punches recorded without signal -------------------------------------

  /// Each entry carries the user it was recorded for; it is only ever sent
  /// as that user.
  Future<List<Json>> readPunchQueue() async {
    final prefs = await SharedPreferences.getInstance();
    final out = <Json>[];
    for (final raw in prefs.getStringList(_kQueue) ?? const <String>[]) {
      try {
        out.add((jsonDecode(raw) as Map).cast<String, dynamic>());
      } catch (_) {
        // Drop anything unreadable rather than block the queue behind it.
      }
    }
    return out;
  }

  Future<void> writePunchQueue(List<Json> queue) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_kQueue, [for (final q in queue) jsonEncode(q)]);
  }
}
