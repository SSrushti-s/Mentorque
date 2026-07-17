// ============================================================================
// Meet link + notification stub
//
// The old repo's OAuth-based Google Calendar integration is explicitly
// called out for removal in the assignment notes ("Remove all OAuth-related
// variables (Google configs)... Focus on core product functionality instead
// of external integration"). So booking still *produces* a meet link and
// "sends" a notification, but both are stubbed rather than wired to a real
// Google account:
//
//   - generateMeetLink(): returns a plausible-looking (but fake) meet.google
//     style URL, deterministic per booking id so it's stable across reloads.
//   - notifyAttendees(): logs to the console instead of sending real email.
//
// Swapping either of these for a real integration later is a one-function
// change — nothing else in the codebase needs to know the difference, since
// routes/admin.routes.js only calls these two exported functions.
// ============================================================================

export function generateMeetLink(bookingId) {
  const code = bookingId.replace(/-/g, '').slice(0, 10);
  return `https://meet.google.com/${code.slice(0, 3)}-${code.slice(3, 7)}-${code.slice(7, 10)}`;
}

export function notifyAttendees({ booking, user, mentor, callType }) {
  // In production this would call an email provider (Resend, SES, etc).
  // Kept as a structured console log so it's easy to see in server logs
  // during grading/demo without needing real SMTP credentials configured.
  console.log('\n📧 [meet.service] Booking confirmation (stubbed email):');
  console.log(`   To: ${user.email}, ${mentor.email}`);
  console.log(`   Subject: Your ${callType.name} call is scheduled`);
  console.log(`   When: ${booking.start_at} — ${booking.end_at} (UTC)`);
  console.log(`   Meet link: ${booking.meet_link}\n`);
}
