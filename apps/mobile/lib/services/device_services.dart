import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:local_auth/local_auth.dart';

import '../data/models.dart';

/// A location reading for a punch.
@immutable
class GeoFix {
  const GeoFix({required this.latitude, required this.longitude, required this.accuracyM, this.mocked = false, this.simulated = false});

  final double latitude;
  final double longitude;
  final double accuracyM;

  /// The phone says this came from a mock-location app. Sent to the server
  /// as-is; the attendance policy decides what to do with it.
  final bool mocked;

  /// Made up by the demo, not read from the device.
  final bool simulated;

  /// Metres from this fix to the centre of [fence].
  double distanceTo(GeoFence fence) => Geolocator.distanceBetween(latitude, longitude, fence.lat, fence.lng);

  /// The fence this fix falls inside, allowing for its accuracy; null if none.
  GeoFence? insideOf(List<GeoFence> fences) {
    for (final f in fences) {
      if (distanceTo(f) <= f.radiusM) return f;
    }
    return null;
  }

  /// The closest fence and how far outside its edge this fix is.
  ({GeoFence fence, double metresOutside})? nearest(List<GeoFence> fences) {
    ({GeoFence fence, double metresOutside})? best;
    for (final f in fences) {
      final outside = math.max(0.0, distanceTo(f) - f.radiusM);
      if (best == null || outside < best.metresOutside) best = (fence: f, metresOutside: outside);
    }
    return best;
  }
}

/// Why a location could not be read, in words for the person holding the phone.
class LocationFailure implements Exception {
  const LocationFailure(this.message, {this.canOpenSettings = false});

  final String message;

  /// The fix is in system settings (permission denied for good, GPS off).
  final bool canOpenSettings;

  @override
  String toString() => message;
}

/// Reads the phone's location, asking for permission only when a punch
/// actually needs it.
class LocationService {
  const LocationService();

  /// The current position. Throws [LocationFailure] with something to show.
  Future<GeoFix> current() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw const LocationFailure('Location is switched off on this phone. Turn it on to clock in.', canOpenSettings: true);
    }
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.denied) {
      throw const LocationFailure('Your attendance policy needs your location to clock in. Allow it when asked.');
    }
    if (permission == LocationPermission.deniedForever) {
      throw const LocationFailure('Location access is blocked for BOSS HRMS. Allow it in Settings to clock in.', canOpenSettings: true);
    }
    try {
      final p = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 20)),
      );
      return GeoFix(latitude: p.latitude, longitude: p.longitude, accuracyM: p.accuracy, mocked: p.isMocked);
    } on LocationServiceDisabledException {
      throw const LocationFailure('Location is switched off on this phone. Turn it on to clock in.', canOpenSettings: true);
    } catch (_) {
      throw const LocationFailure('Could not get a location fix. Move somewhere with a clearer view of the sky and try again.');
    }
  }

  /// Whether permission is already granted, without prompting.
  Future<bool> hasPermission() async {
    final p = await Geolocator.checkPermission();
    return p == LocationPermission.always || p == LocationPermission.whileInUse;
  }

  Future<void> openSettings() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      await Geolocator.openLocationSettings();
    } else {
      await Geolocator.openAppSettings();
    }
  }

  /// A made-up fix just inside [fence], for the demo.
  GeoFix simulatedInside(GeoFence fence) => GeoFix(
        latitude: fence.lat + 0.00012,
        longitude: fence.lng - 0.00009,
        accuracyM: 8,
        simulated: true,
      );
}

/// Face ID / fingerprint, for the app lock and for confirming punches and
/// bulk approvals.
class BiometricService {
  BiometricService({LocalAuthentication? auth}) : _auth = auth ?? LocalAuthentication();

  final LocalAuthentication _auth;

  /// Whether this phone can check a face, fingerprint or device passcode.
  Future<bool> available() async {
    try {
      return await _auth.isDeviceSupported();
    } catch (_) {
      return false;
    }
  }

  /// "Face ID", "Fingerprint" or a generic word, for labels.
  Future<String> label() async {
    try {
      final types = await _auth.getAvailableBiometrics();
      if (types.contains(BiometricType.face)) return defaultTargetPlatform == TargetPlatform.iOS ? 'Face ID' : 'Face unlock';
      if (types.contains(BiometricType.fingerprint)) return defaultTargetPlatform == TargetPlatform.iOS ? 'Touch ID' : 'Fingerprint';
    } catch (_) {
      // Fall through to the generic label.
    }
    return 'Biometrics';
  }

  /// Asks the person to prove it is them. True when they did; false when
  /// they cancelled or the check could not run.
  Future<bool> confirm(String reason) async {
    try {
      return await _auth.authenticate(localizedReason: reason, persistAcrossBackgrounding: true);
    } on LocalAuthException {
      return false;
    } catch (_) {
      return false;
    }
  }
}

/// Takes the selfie an attendance policy can require with a punch.
class SelfieService {
  SelfieService({ImagePicker? picker}) : _picker = picker ?? ImagePicker();

  final ImagePicker _picker;

  /// Opens the front camera. Returns the photo's path, or null if cancelled.
  /// Sized down so it stays well under the server's 5 MB limit.
  Future<String?> capture() async {
    final shot = await _picker.pickImage(
      source: ImageSource.camera,
      preferredCameraDevice: CameraDevice.front,
      maxWidth: 1280,
      maxHeight: 1280,
      imageQuality: 80,
    );
    return shot?.path;
  }
}
