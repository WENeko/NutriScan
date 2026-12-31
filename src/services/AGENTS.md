# Notifications
- The pillbox and its notifications share one occurrence identity (`intakeActions`), so validating a dose from either place never records it twice.
- Schedule weigh-in reminders only through weighinNotifications with reserved IDs and local calendar arithmetic; use isExactNotification to prevent unsolicited exact-alarm prompts during automatic sync.
- Keep intake reminders in intakeReminders: per-user SQLite records on Android, local browser preferences otherwise; reserve IDs 740000–749999 and weekly device-calendar schedules to isolate them from weigh-ins and avoid rolling expiry. Request permissions only after explicit activation.
- Keep meal-feedback reminders in feedbackReminders, IDs 760000–769999, rebuilt from the loaded meals, so edited, deleted or rated meals never notify.
- Meal feedback lives only in SQLite `local_meal_feedback` (Preferences on web), never in cloud tables or food catalogues, because it is private local data.
  
- Sleep nights live only in SQLite `local_sleep_logs` (Preferences on web), never in cloud tables, because they are private health data; aggregate raw sessions only through `utils/sleep`, which avoids adding two apps' records of one night.

# Local database
- cloudRepository writes land in SQLite first and return local rows; the cloud copy goes through the persistent outbox (local-db/outbox.ts), and background pulls pause while it is non-empty, so no screen waits on the network and pulls never undo unsent writes.
