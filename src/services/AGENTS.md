# Notifications
- Schedule weigh-in reminders only through weighinNotifications with reserved IDs and local calendar arithmetic; use isExactNotification to prevent unsolicited exact-alarm prompts during automatic sync.
- Keep intake reminders in intakeReminders: per-user SQLite records on Android, local browser preferences otherwise; reserve IDs 740000–749999 and weekly device-calendar schedules to isolate them from weigh-ins and avoid rolling expiry. Request permissions only after explicit activation.
  
# Local database
- Id-filtered updates/deletes in cloudRepository apply to SQLite first and replicate in background; pending deletes are hidden from background pulls and each cloud signature refreshes screens once, so refreshes never loop or resurrect rows.
  
