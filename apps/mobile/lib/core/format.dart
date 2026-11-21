import 'package:intl/intl.dart';

/// Formatting shared by every screen, so an amount or a time never appears
/// two different ways.
abstract final class Fmt {
  static final _inr = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
  static final _inrPaise = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 2);
  static final _time = DateFormat('hh:mm a');
  static final _dayShort = DateFormat('EEE, d MMM');
  static final _dayLong = DateFormat('EEEE, d MMMM');
  static final _date = DateFormat('d MMM yyyy');
  static final _dayMonth = DateFormat('d MMM');
  static final _monthYear = DateFormat('MMMM yyyy');
  static final _monthShortYear = DateFormat('MMM yyyy');
  static final _iso = DateFormat('yyyy-MM-dd');

  /// "₹2,48,500" with Indian digit grouping.
  static String inr(num amount, {bool paise = false}) =>
      (paise ? _inrPaise : _inr).format(amount);

  /// "18.5" or "12", never "12.0".
  static String days(num n) {
    if (n == n.roundToDouble()) return n.toStringAsFixed(0);
    final s = n.toStringAsFixed(2);
    return s.endsWith('0') ? s.substring(0, s.length - 1) : s;
  }

  /// "2 days", "1 day", "0.5 day".
  static String dayCount(num n) => '${days(n)} ${n <= 1 ? 'day' : 'days'}';

  /// "09:28 AM"
  static String time(DateTime d) => _time.format(d);

  /// "Wed, 24 Oct"
  static String dayShort(DateTime d) => _dayShort.format(d);

  /// "Wednesday, 24 October"
  static String dayLong(DateTime d) => _dayLong.format(d);

  /// "24 Oct 2026"
  static String date(DateTime d) => _date.format(d);

  /// "24 Oct"
  static String dayMonth(DateTime d) => _dayMonth.format(d);

  /// "October 2026"
  static String monthYear(DateTime d) => _monthYear.format(d);

  /// "Oct 2026"
  static String monthShortYear(DateTime d) => _monthShortYear.format(d);

  /// "2026-10-24", the form the server takes dates in.
  static String isoDate(DateTime d) => _iso.format(d);

  /// "24 Oct" for one day, "24 – 26 Oct" within a month, else both in full.
  static String dateRange(DateTime from, DateTime to) {
    if (from.year == to.year && from.month == to.month && from.day == to.day) return dayShort(from);
    if (from.year == to.year && from.month == to.month) return '${from.day} – ${dayMonth(to)}';
    return '${dayMonth(from)} – ${dayMonth(to)}';
  }

  /// "04:12:47" from a duration.
  static String clock(Duration d) {
    final s = d.isNegative ? Duration.zero : d;
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(s.inHours)}:${two(s.inMinutes % 60)}:${two(s.inSeconds % 60)}';
  }

  /// "9h 03m" from minutes.
  static String hoursMinutes(int minutes) {
    final m = minutes < 0 ? 0 : minutes;
    return '${m ~/ 60}h ${(m % 60).toString().padLeft(2, '0')}m';
  }

  /// "09:30 AM" from minutes after midnight.
  static String minuteOfDay(int minutes) {
    final m = ((minutes % 1440) + 1440) % 1440;
    final h = m ~/ 60;
    final h12 = h % 12 == 0 ? 12 : h % 12;
    return '${h12.toString().padLeft(2, '0')}:${(m % 60).toString().padLeft(2, '0')} ${h < 12 ? 'AM' : 'PM'}';
  }

  /// "Good morning" by the hour on the phone.
  static String greeting(DateTime now) {
    final h = now.hour;
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  /// "just now", "12m ago", "3h ago", "2d ago", then the date.
  static String ago(DateTime then, {DateTime? now}) {
    final diff = (now ?? DateTime.now()).difference(then);
    if (diff.inMinutes < 1) return 'just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    if (diff.inDays < 7) return '${diff.inDays}d ago';
    return dayMonth(then);
  }

  /// "in 4 days", "tomorrow", "today".
  static String inDays(int n) => switch (n) {
        <= 0 => 'today',
        1 => 'tomorrow',
        _ => 'in $n days',
      };
}
