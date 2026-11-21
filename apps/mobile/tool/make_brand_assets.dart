// Builds the app's brand images from the master logo:
//   dart run tool/make_brand_assets.dart
//
// The master (assets/brand/logo_master.png) is a dark rounded tile with white
// outside its corners. Icons must be full-bleed squares, so this crops to the
// dark interior, keeping the shield centred, and checks no white remains.
import 'dart:io';
import 'dart:math' show sqrt;

import 'package:image/image.dart' as img;

void main() {
  final master = img.decodePng(File('assets/brand/logo_master.png').readAsBytesSync())!;
  if (master.width != master.height) throw StateError('The master logo must be square.');
  final s = master.width;

  // 11% in from each edge clears the rounded corners; the shield then fills
  // about two thirds of the square, inside Android's adaptive-icon safe zone.
  final inset = (s * 0.11).round();
  final side = s - inset * 2;
  final square = img.copyCrop(master, x: inset, y: inset, width: side, height: side);

  for (final (x, y) in [(0, 0), (side - 1, 0), (0, side - 1), (side - 1, side - 1)]) {
    final p = square.getPixel(x, y);
    final brightness = (p.r + p.g + p.b) / 3;
    if (brightness > 60) throw StateError('Corner ($x, $y) is not dark ($brightness): adjust the inset.');
  }

  // 1024 for the stores and the icon generator; 512 for use inside the app.
  File('assets/brand/app_icon.png').writeAsBytesSync(img.encodePng(img.copyResize(square, width: 1024, height: 1024, interpolation: img.Interpolation.cubic)));
  File('assets/brand/logo.png').writeAsBytesSync(img.encodePng(img.copyResize(square, width: 512, height: 512, interpolation: img.Interpolation.cubic)));

  // Launch screens: the logo with its corners rounded off (transparent), on
  // the app's dark background. Android shows it at its pixel size; iOS at
  // 1x/2x/3x of 120 points.
  img.Image rounded(int size) {
    final out = img.copyResize(square, width: size, height: size, interpolation: img.Interpolation.cubic).convert(numChannels: 4);
    final r = size * 0.22;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        // Distance outside the rounded corner, for a soft one-pixel edge.
        final cx = x < r ? r : (x > size - 1 - r ? size - 1 - r : x.toDouble());
        final cy = y < r ? r : (y > size - 1 - r ? size - 1 - r : y.toDouble());
        final d = ((x - cx) * (x - cx) + (y - cy) * (y - cy));
        if (d <= (r - 1) * (r - 1)) continue;
        final dist = sqrt(d.toDouble());
        final a = (r - dist).clamp(0.0, 1.0);
        final p = out.getPixel(x, y);
        out.setPixelRgba(x, y, p.r, p.g, p.b, (255 * a).round());
      }
    }
    return out;
  }

  Directory('android/app/src/main/res/drawable-nodpi').createSync(recursive: true);
  File('android/app/src/main/res/drawable-nodpi/splash_logo.png').writeAsBytesSync(img.encodePng(rounded(432)));
  const iosDir = 'ios/Runner/Assets.xcassets/LaunchImage.imageset';
  for (final (name, size) in [('LaunchImage.png', 120), ('LaunchImage@2x.png', 240), ('LaunchImage@3x.png', 360)]) {
    File('$iosDir/$name').writeAsBytesSync(img.encodePng(rounded(size)));
  }

  final bg = square.getPixel(side ~/ 2, 4);
  stdout.writeln('Wrote app_icon.png and logo.png from a ${side}px crop. Edge colour #${bg.r.toInt().toRadixString(16).padLeft(2, '0')}${bg.g.toInt().toRadixString(16).padLeft(2, '0')}${bg.b.toInt().toRadixString(16).padLeft(2, '0')}');
}
