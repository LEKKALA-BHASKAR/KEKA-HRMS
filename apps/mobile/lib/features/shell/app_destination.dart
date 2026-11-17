/// The places in the app something can send you to.
///
/// Kept apart from [AppLinks] (which imports every screen) so that code with
/// no interface of its own, such as the assistant's reasoning, can name a
/// destination without depending on the screens.
enum AppDestination {
  home,
  shift,
  assistant,
  inbox,
  portal,
  leave,
  applyLeave,
  payslips,
  holidays,
  notifications,
  requestWfh,
  regularize,
}
